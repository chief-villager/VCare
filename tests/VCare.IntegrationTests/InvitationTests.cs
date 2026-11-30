using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Data.SqlClient;
using Xunit;

namespace VCare.IntegrationTests;

// An admin adds a member of staff without choosing their password. The person gets
// an email linking to the web app's accept-invite page, and chooses it there.
[Collection(SqlServerCollection.Name)]
public sealed class InvitationTests(SqlServerFixture sql)
{
    private const string Chosen = "Chosen!Passw0rd";

    [Fact]
    public async Task An_invited_member_of_staff_sets_their_own_password_and_can_sign_in()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var (email, userName) = Unique("ola");
        Assert.Equal(HttpStatusCode.Created, (await home.Admin.PostAsJsonAsync("/api/staff", new
        {
            firstName = "Ola", lastName = "New", email, phoneNumber = "07000000009", address = "2 High Street",
            role = "Carer", userName,
        })).StatusCode);

        // Sign-in is by username, so the invitation has to say what it is.
        var invitation = sql.Api.Emails.Latest(email, "Invitation");
        Assert.Equal(userName, invitation.UserName);
        var link = new Uri(invitation.Url);
        Assert.Equal("http://localhost/accept-invite", link.GetLeftPart(UriPartial.Path));
        var query = QueryHelpers.ParseQuery(link.Query);
        using var anonymous = sql.Api.CreateClient();
        Assert.Equal(HttpStatusCode.NoContent, (await anonymous.PostAsJsonAsync("/api/auth/accept-invite",
            new { email, token = query["token"].ToString(), password = "Chosen!Passw0rd" })).StatusCode);

        // Everything they sign in with comes from the email and what they chose.
        Assert.Equal(HttpStatusCode.OK, (await anonymous.PostAsJsonAsync("/api/auth/login",
            new { userName = invitation.UserName, password = "Chosen!Passw0rd" })).StatusCode);
        Assert.DoesNotContain(sql.Api.Emails.All, e => e.To == email && e.Kind == "Verification");
    }

    [Fact]
    public async Task An_invitation_works_once()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var invited = await InviteAsync(home, "once");
        using var anonymous = sql.Api.CreateClient();
        Assert.Equal(HttpStatusCode.NoContent, (await AcceptAsync(anonymous, invited, Chosen)).StatusCode);

        // Whoever else holds the link, from a forwarded email say, can't use it to take the account over.
        var again = await AcceptAsync(anonymous, invited, "Another!Passw0rd");

        await AssertRefusedAsync(again, HttpStatusCode.BadRequest, "Auth.InvalidInvitation");
    }

    [Fact]
    public async Task A_deactivated_member_of_staff_cannot_use_their_invitation()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var invited = await InviteAsync(home, "gone");
        Assert.Equal(HttpStatusCode.NoContent, (await home.Admin.PostAsJsonAsync(
            $"/api/staff/{invited.StaffId}/deactivate", new { reason = "Did not start" })).StatusCode);

        using var anonymous = sql.Api.CreateClient();
        var accepted = await AcceptAsync(anonymous, invited, Chosen);

        await AssertRefusedAsync(accepted, HttpStatusCode.BadRequest, "Auth.InvalidInvitation");
        Assert.NotEqual(HttpStatusCode.OK, (await anonymous.PostAsJsonAsync("/api/auth/login",
            new { userName = invited.UserName, password = Chosen })).StatusCode);
    }

    [Fact]
    public async Task A_member_of_staff_given_a_password_verifies_their_email_through_the_app()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var (email, userName) = Unique("pat");
        Assert.Equal(HttpStatusCode.Created, (await home.Admin.PostAsJsonAsync("/api/staff", new
        {
            firstName = "Pat", lastName = "New", email, phoneNumber = "07000000010", address = "2 High Street",
            role = "Carer", password = TestHome.Password, userName,
        })).StatusCode);

        var link = sql.Api.Emails.LinkFor(email, "Verification");
        Assert.StartsWith("http://localhost/verify-email?", link);
        Assert.DoesNotContain(sql.Api.Emails.All, e => e.To == email && e.Kind == "Invitation");

        // The page hands the query string on to the API.
        using var anonymous = sql.Api.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync("/api/auth/verify-email" + new Uri(link).Query)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.PostAsJsonAsync("/api/auth/login",
            new { userName, password = TestHome.Password })).StatusCode);
    }

    // Spends one of the registrations the whole run shares (10 per 15 minutes from one address).
    [Fact]
    public async Task Registering_a_home_still_needs_the_admins_password()
    {
        var (email, userName) = Unique("first");
        var officeEmail = $"office.{userName}@home.test";
        var before = await CareHomeRowsAsync(officeEmail);
        using var anonymous = sql.Api.CreateClient();
        var refused = await anonymous.PostAsJsonAsync("/api/carehome", new
        {
            careHome = new { name = "Birch House", address = "3 High Street", email = officeEmail, timeZoneId = "Europe/London" },
            // The first admin can't be invited: there is no admin yet to invite them, and no home to invite them to.
            admin = new { firstName = "Bo", lastName = "Admin", email, phoneNumber = "07000000011", address = "3 High Street", userName },
        });

        await AssertRefusedAsync(refused, HttpStatusCode.BadRequest, "Staffs.PasswordRequired");
        // Refused before anything was written. The cleanup after a failed admin deletes
        // the home outright, so its audit rows are what would show it had been made.
        Assert.Equal(before, await CareHomeRowsAsync(officeEmail));
        Assert.Equal(0, before.Homes);
    }

    private sealed record Invited(Guid StaffId, string Email, string UserName, string Token);

    private async Task<Invited> InviteAsync(TestHome home, string prefix)
    {
        var (email, userName) = Unique(prefix);
        var created = await home.Admin.PostAsJsonAsync("/api/staff", new
        {
            firstName = "New", lastName = "Starter", email, phoneNumber = "07000000012", address = "2 High Street",
            role = "Carer", userName,
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var staffId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        // Read raw: a header that isn't a URL wouldn't parse as one.
        var location = created.Headers.NonValidated["Location"].ToString();
        Assert.Equal($"/api/staff/{staffId}", location);
        Assert.DoesNotContain("@", location);
        var token = QueryHelpers.ParseQuery(new Uri(sql.Api.Emails.LinkFor(email, "Invitation")).Query)["token"].ToString();
        Assert.NotEmpty(token);
        return new Invited(staffId, email, userName, token);
    }

    // The tests in this collection run one at a time, so no other registration can
    // move the audit count in between.
    private async Task<(int Homes, int Audited)> CareHomeRowsAsync(string email)
    {
        await using var connection = new SqlConnection(sql.ConnectionString);
        await connection.OpenAsync();
        // Row-level security hides every care home from a connection that hasn't said whose data it reads.
        await using var command = new SqlCommand("""
            EXEC sp_set_session_context N'AllCareHomes', 1;
            SELECT (SELECT COUNT(*) FROM CareHomes.CareHomes WHERE Email = @email),
                   (SELECT COUNT(*) FROM audit.AuditEntries WHERE EntityType = N'CareHome');
            """, connection);
        command.Parameters.AddWithValue("@email", email);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.True(await reader.ReadAsync());
        return (reader.GetInt32(0), reader.GetInt32(1));
    }

    private static Task<HttpResponseMessage> AcceptAsync(HttpClient client, Invited invited, string password) =>
        client.PostAsJsonAsync("/api/auth/accept-invite", new { email = invited.Email, token = invited.Token, password });

    private static async Task AssertRefusedAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(status == response.StatusCode, $"Expected {status}, got {response.StatusCode}: {body}");
        Assert.True(JsonDocument.Parse(body).RootElement.TryGetProperty("code", out var actual), body);
        Assert.Equal(code, actual.GetString());
    }

    private static (string Email, string UserName) Unique(string prefix)
    {
        var hex = Guid.NewGuid().ToString("N")[..8];
        return ($"{prefix}.{hex}@staff.test", $"{prefix}.{hex}");
    }
}
