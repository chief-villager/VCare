using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace VCare.IntegrationTests;

[Collection(SqlServerCollection.Name)]
public class WireFormatTests(SqlServerFixture sql)
{
    [Fact]
    public async Task Enums_are_sent_by_name()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var resident = await home.RegisterResidentAsync("Hannah");
        var summary = await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}");
        Assert.Equal("Unknown", summary.GetProperty("allergyStatus").GetString());
        Assert.Equal("Current", summary.GetProperty("residency").GetString());
    }

    [Fact]
    public async Task A_weekly_schedules_days_come_back_in_the_form_they_were_sent()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var resident = await home.RegisterResidentAsync("Wura");
        Assert.True((await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/allergies/none", new { })).IsSuccessStatusCode);
        var created = await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/medication", new
        {
            medicatioName = "Alendronic acid 70 mg tablets", medicationRoute = "ORAL", instructions = "Before breakfast",
            startDate = "2026-11-02", endDate = (string?)null, prescriber = "Dr Okafor", isPrn = false,
            prnIndication = (string?)null, prnMinIntervalMinutes = (int?)null, prnMaxDose24h = (string?)null,
            isControlledDrug = false, status = "Active",
            schedules = new[] { new { dose = "1 tablet", fType = "SpecificWeekdays", times = new[] { "07:00:00" },
                intervalDays = 0, daysOfWeek = "Mon, Thu", anchorDate = (string?)null,
                effectiveFrom = "2026-11-02", effectiveTo = (string?)null, sequence = 1 } },
        });
        Assert.True(created.IsSuccessStatusCode, await created.Content.ReadAsStringAsync());
        var orderId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("orderId").GetGuid();

        var order = await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/medication/{orderId}");

        Assert.Equal("Mon, Thu", order.GetProperty("schedules")[0].GetProperty("daysOfWeek").GetString());
        Assert.Equal("SpecificWeekdays", order.GetProperty("schedules")[0].GetProperty("fType").GetString());
        Assert.Equal("ORAL", order.GetProperty("route").GetString());
    }

    [Fact]
    public async Task A_check_in_time_is_sent_as_utc()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var carer = await home.AddCarerAsync("Bisi");
        var resident = await home.RegisterResidentAsync("Clara");
        // The visit is now on the home's own clock, so the test doesn't depend on when it runs.
        var london = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, "Europe/London");
        Assert.True((await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/visit", new
        {
            visitDays = new[] { london.ToString("yyyy-MM-dd") }, visitTime = london.ToString("HH:mm:00"),
        })).IsSuccessStatusCode);
        var visitId = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/visit"))[0].GetProperty("id").GetGuid();
        Assert.True((await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/visit/{visitId}/assign", new { staffId = carer.StaffId })).IsSuccessStatusCode);
        Assert.True((await carer.Client.PostAsync($"/api/patient/{resident}/visit/{visitId}/check-in", null)).IsSuccessStatusCode);

        var visit = await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/visit/{visitId}");
        var sent = visit.GetProperty("records")[0].GetProperty("checkedInAt").GetString()!;

        Assert.EndsWith("Z", sent);
        // Right in absolute terms, not just labelled: CI runs in UTC and would hide a shifted value.
        Assert.InRange(DateTimeOffset.Parse(sent), DateTimeOffset.UtcNow.AddMinutes(-1), DateTimeOffset.UtcNow.AddMinutes(1));
    }

    [Fact]
    public async Task Audit_and_care_plan_version_times_are_sent_as_utc()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var resident = await home.RegisterResidentAsync("Doris");
        Assert.Equal(HttpStatusCode.Created, (await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/careplan",
            new { goal = "Eat well", diagnoses = new[] { new { name = "Low appetite", goalDescription = "Keep weight steady", intervention = "Offer snacks between meals" } } })).StatusCode);

        var entry = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/audit"))[0];
        var version = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/careplan/versions"))[0];

        Assert.EndsWith("Z", entry.GetProperty("occurredAt").GetString());
        Assert.EndsWith("Z", version.GetProperty("editedAt").GetString());
    }

    [Fact]
    public async Task The_trail_pages_from_the_same_instant_whatever_offset_before_is_written_in()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var resident = await home.RegisterResidentAsync("Grace");
        Assert.Equal(HttpStatusCode.OK, (await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/allergies",
            new { substance = "Latex", reaction = "Hives", severity = "Moderate" })).StatusCode);
        var trail = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/audit")).EnumerateArray().ToList();
        var newest = DateTimeOffset.Parse(trail[0].GetProperty("occurredAt").GetString()!);

        var summer = Uri.EscapeDataString(newest.ToOffset(TimeSpan.FromHours(1)).ToString("O"));
        var older = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/audit?before={summer}")).EnumerateArray().ToList();

        Assert.All(older, e => Assert.True(DateTimeOffset.Parse(e.GetProperty("occurredAt").GetString()!) < newest));
        Assert.Equal(trail.Count(e => DateTimeOffset.Parse(e.GetProperty("occurredAt").GetString()!) < newest), older.Count);
    }
}
