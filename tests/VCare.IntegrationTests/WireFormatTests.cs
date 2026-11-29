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
}
