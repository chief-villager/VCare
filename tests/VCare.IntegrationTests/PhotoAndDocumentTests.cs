using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Xunit;

namespace VCare.IntegrationTests;

[Collection(SqlServerCollection.Name)]
public class PhotoAndDocumentTests(SqlServerFixture sql)
{
    // A valid 1x1 PNG.
    private static readonly byte[] Png = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");

    private static readonly byte[] Pdf = Encoding.ASCII.GetBytes("%PDF-1.4\n%test\n");

    private static async Task<HttpResponseMessage> UploadAsync(HttpClient client, string url, byte[] bytes, string fileName)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(bytes), "formFile", fileName);
        return await client.PostAsync(url, form);
    }

    [Fact]
    public async Task A_residents_photo_is_on_the_list_and_can_be_fetched()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var resident = await home.RegisterResidentAsync("Pat");
        Assert.Equal(HttpStatusCode.OK, (await UploadAsync(home.Admin, $"/api/patient/{resident}/profile-image", Png, "pat.png")).StatusCode);

        var listed = Assert.Single((await home.Admin.GetFromJsonAsync<JsonElement>("/api/patient")).EnumerateArray(),
            r => r.GetProperty("id").GetGuid() == resident);
        Assert.True(listed.GetProperty("hasPhoto").GetBoolean());

        var photo = await home.Admin.GetAsync($"/api/patient/{resident}/profile-image");
        Assert.Equal(HttpStatusCode.OK, photo.StatusCode);
        Assert.Equal("image/png", photo.Content.Headers.ContentType!.MediaType);
        Assert.Equal(Png, await photo.Content.ReadAsByteArrayAsync());
        Assert.Contains("private", photo.Headers.CacheControl!.ToString());
    }

    [Fact]
    public async Task A_resident_without_a_photo_says_so()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var resident = await home.RegisterResidentAsync("Quinn");

        var photo = await home.Admin.GetAsync($"/api/patient/{resident}/profile-image");

        Assert.Equal(HttpStatusCode.NotFound, photo.StatusCode);
        Assert.Equal("Patients.NoPhoto", (await photo.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
        var listed = Assert.Single((await home.Admin.GetFromJsonAsync<JsonElement>("/api/patient")).EnumerateArray(),
            r => r.GetProperty("id").GetGuid() == resident);
        Assert.False(listed.GetProperty("hasPhoto").GetBoolean());
    }

    [Fact]
    public async Task Another_homes_resident_photo_is_not_found()
    {
        var oak = await sql.Homes.GetAsync("Oak House");
        var elm = await sql.Homes.GetAsync("Elm House");
        var resident = await oak.RegisterResidentAsync("Rhys");
        Assert.Equal(HttpStatusCode.OK, (await UploadAsync(oak.Admin, $"/api/patient/{resident}/profile-image", Png, "rhys.png")).StatusCode);

        var photo = await elm.Admin.GetAsync($"/api/patient/{resident}/profile-image");

        Assert.Equal(HttpStatusCode.NotFound, photo.StatusCode);
        Assert.Equal("Patients.NotFound", (await photo.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }

    [Fact]
    public async Task A_resident_in_hospital_is_marked_away_on_the_list()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var resident = await home.RegisterResidentAsync("Sade");

        async Task<JsonElement> ListedAsync() => Assert.Single(
            (await home.Admin.GetFromJsonAsync<JsonElement>("/api/patient")).EnumerateArray(),
            r => r.GetProperty("id").GetGuid() == resident);

        Assert.Equal(JsonValueKind.Null, (await ListedAsync()).GetProperty("away").ValueKind);

        Assert.True((await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/absences", new { kind = "Hospital" })).IsSuccessStatusCode);
        Assert.Equal("Hospital", (await ListedAsync()).GetProperty("away").GetString());

        Assert.True((await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/absences/end", new { endedAt = (DateTime?)null })).IsSuccessStatusCode);
        Assert.Equal(JsonValueKind.Null, (await ListedAsync()).GetProperty("away").ValueKind);
    }

    [Fact]
    public async Task A_discharged_resident_is_not_marked_away()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var resident = await home.RegisterResidentAsync("Tobi");
        Assert.Equal(HttpStatusCode.NoContent, (await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/discharge", new { destination = "Home" })).StatusCode);

        var listed = Assert.Single((await home.Admin.GetFromJsonAsync<JsonElement>("/api/patient")).EnumerateArray(),
            r => r.GetProperty("id").GetGuid() == resident);

        Assert.Equal("Discharged", listed.GetProperty("residency").GetString());
        Assert.Equal(JsonValueKind.Null, listed.GetProperty("away").ValueKind);
    }

    [Fact]
    public async Task A_residents_documents_are_listed_by_name()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var resident = await home.RegisterResidentAsync("Uche");
        var uploaded = await UploadAsync(home.Admin, $"/api/patient/{resident}/document?fileName=consent.pdf", Pdf, "consent.pdf");
        Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        var key = (await uploaded.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("key").GetString();

        var listed = await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/documents");

        var item = Assert.Single(listed.EnumerateArray());
        Assert.Equal("consent.pdf", item.GetProperty("fileName").GetString());
        Assert.Equal(key, item.GetProperty("key").GetString());
    }

    [Fact]
    public async Task Another_homes_resident_documents_are_not_listed()
    {
        var oak = await sql.Homes.GetAsync("Oak House");
        var elm = await sql.Homes.GetAsync("Elm House");
        var resident = await oak.RegisterResidentAsync("Vera");

        var listed = await elm.Admin.GetAsync($"/api/patient/{resident}/documents");

        Assert.Equal(HttpStatusCode.NotFound, listed.StatusCode);
        Assert.Equal("Patients.NotFound", (await listed.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }

    [Fact]
    public async Task A_staff_members_photo_can_be_fetched_by_a_carer_and_their_documents_listed_by_an_admin()
    {
        var home = await sql.Homes.GetAsync("Oak House");
        var carer = await home.AddCarerAsync("Wale");
        Assert.Equal(HttpStatusCode.OK, (await UploadAsync(home.Admin, $"/api/staff/{carer.StaffId}/profile-image", Png, "wale.png")).StatusCode);
        var uploaded = await UploadAsync(home.Admin, $"/api/staff/{carer.StaffId}/document?fileName=dbs.pdf", Pdf, "dbs.pdf");
        Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        var key = (await uploaded.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("key").GetString();

        var photo = await carer.Client.GetAsync($"/api/staff/{carer.StaffId}/profile-image");
        Assert.Equal(HttpStatusCode.OK, photo.StatusCode);
        Assert.Equal(Png, await photo.Content.ReadAsByteArrayAsync());
        Assert.Contains("private", photo.Headers.CacheControl!.ToString());
        Assert.True((await home.Admin.GetFromJsonAsync<JsonElement>($"/api/staff/{carer.StaffId}")).GetProperty("hasPhoto").GetBoolean());

        var item = Assert.Single((await home.Admin.GetFromJsonAsync<JsonElement>($"/api/staff/{carer.StaffId}/documents")).EnumerateArray());
        Assert.Equal("dbs.pdf", item.GetProperty("fileName").GetString());
        Assert.Equal(key, item.GetProperty("key").GetString());
        Assert.Equal(HttpStatusCode.Forbidden, (await carer.Client.GetAsync($"/api/staff/{carer.StaffId}/documents")).StatusCode);
    }

    [Fact]
    public async Task A_staff_member_without_a_photo_says_so()
    {
        var home = await sql.Homes.GetAsync("Oak House");

        var photo = await home.Admin.GetAsync($"/api/staff/{home.AdminStaffId}/profile-image");

        Assert.Equal(HttpStatusCode.NotFound, photo.StatusCode);
        Assert.Equal("Staffs.NoPhoto", (await photo.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }
}
