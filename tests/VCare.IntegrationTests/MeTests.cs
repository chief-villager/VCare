using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace VCare.IntegrationTests;

[Collection(SqlServerCollection.Name)]
public class MeTests(SqlServerFixture sql)
{
    [Fact]
    public async Task An_admin_sees_who_they_are_and_their_homes_clock()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var me = await home.Admin.GetFromJsonAsync<JsonElement>("/api/me");
        Assert.Equal(home.AdminStaffId, me.GetProperty("staffId").GetGuid());
        Assert.Equal("Ada", me.GetProperty("firstName").GetString());
        Assert.Equal("admin", me.GetProperty("role").GetString(), ignoreCase: true);
        Assert.Equal("Oak House", me.GetProperty("careHome").GetProperty("name").GetString());
        Assert.Equal("Europe/London", me.GetProperty("careHome").GetProperty("timeZoneId").GetString());
    }

    [Fact]
    public async Task A_carer_sees_their_own_role()
    {
        var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Ngozi");
        var me = await carer.Client.GetFromJsonAsync<JsonElement>("/api/me");
        Assert.Equal(carer.StaffId, me.GetProperty("staffId").GetGuid());
        Assert.Equal("carer", me.GetProperty("role").GetString(), ignoreCase: true);
    }

    [Fact]
    public async Task Without_a_token_it_is_refused()
    {
        using var anonymous = sql.Api.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/me")).StatusCode);
    }

    [Fact]
    public async Task Any_member_of_staff_can_read_their_homes_details()
    {
        var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Ife");
        var home = await carer.Client.GetFromJsonAsync<JsonElement>("/api/carehome/me");
        Assert.Equal("Europe/London", home.GetProperty("timeZoneId").GetString());
    }
}
