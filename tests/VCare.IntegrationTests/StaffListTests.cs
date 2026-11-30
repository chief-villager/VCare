using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace VCare.IntegrationTests;

[Collection(SqlServerCollection.Name)]
public sealed class StaffListTests(SqlServerFixture sql)
{
    [Fact]
    public async Task The_list_has_every_member_of_the_home_with_their_role_and_whether_they_are_active()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var tola = await home.AddCarerAsync("Tola");
        var remi = await home.AddCarerAsync("Remi");
        Assert.Equal(HttpStatusCode.NoContent, (await home.Admin.PostAsJsonAsync(
            $"/api/staff/{remi.StaffId}/deactivate", new { reason = "Left the home" })).StatusCode);

        var list = (await home.Admin.GetFromJsonAsync<JsonElement>("/api/staff")).EnumerateArray().ToList();

        var admin = Assert.Single(list, s => s.GetProperty("id").GetGuid() == home.AdminStaffId);
        Assert.Equal("admin", admin.GetProperty("role").GetString(), ignoreCase: true);
        Assert.True(Assert.Single(list, s => s.GetProperty("id").GetGuid() == tola.StaffId).GetProperty("isActive").GetBoolean());
        // Still listed, so their name stays on what they recorded.
        Assert.False(Assert.Single(list, s => s.GetProperty("id").GetGuid() == remi.StaffId).GetProperty("isActive").GetBoolean());
    }

    [Fact]
    public async Task The_list_leaves_out_contact_details()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var item = (await home.Admin.GetFromJsonAsync<JsonElement>("/api/staff")).EnumerateArray().First();
        Assert.False(item.TryGetProperty("email", out _));
        Assert.False(item.TryGetProperty("phoneNumber", out _));
        Assert.False(item.TryGetProperty("address", out _));
    }

    [Fact]
    public async Task A_carer_can_read_the_list() // the witness picker and the MAR's staff key need it
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var carer = await home.AddCarerAsync("Yemi");
        var list = (await carer.Client.GetFromJsonAsync<JsonElement>("/api/staff")).EnumerateArray();
        Assert.Contains(list, s => s.GetProperty("id").GetGuid() == carer.StaffId);
    }

    [Fact]
    public async Task Another_home_sees_none_of_them()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var elsewhere = await sql.Homes.GetAsync("Elm House");
        var list = (await elsewhere.Admin.GetFromJsonAsync<JsonElement>("/api/staff")).EnumerateArray();
        Assert.DoesNotContain(list, s => s.GetProperty("id").GetGuid() == home.AdminStaffId);
    }
}
