using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Xunit;

namespace VCare.Api.Tests;

// The committed OpenAPI document is the contract the front ends are built from.
// This fails when what the API serves no longer matches it.
public class OpenApiContractTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static readonly JsonSerializerOptions Indented = new()
    {
        WriteIndented = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    [Fact]
    public async Task The_committed_openapi_document_matches_what_the_api_serves()
    {
        // The document is only mapped in Development; the shared factory runs as Testing.
        using var development = factory.WithWebHostBuilder(b => b.UseEnvironment("Development"));
        var served = JsonNode.Parse(await development.CreateClient().GetStringAsync("/openapi/v1.json"))!.AsObject();
        var path = Path.Combine(RepoRoot(), "postman", "specs", "VCare.Api | v1", "index.json");
        var committed = JsonNode.Parse(await File.ReadAllTextAsync(path))!.AsObject();

        // The servers list differs per host; the committed one is Postman's.
        served.Remove("servers");
        var servers = committed["servers"]?.DeepClone();
        committed.Remove("servers");

        if (Environment.GetEnvironmentVariable("VCARE_UPDATE_OPENAPI") == "1")
        {
            await File.WriteAllTextAsync(path, WithServers(served, servers));
            return;
        }

        Assert.True(JsonNode.DeepEquals(committed, served),
            "The API's OpenAPI document has changed. Regenerate it: " +
            "VCARE_UPDATE_OPENAPI=1 dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests");
    }

    private static string WithServers(JsonObject served, JsonNode? servers)
    {
        var result = new JsonObject();
        foreach (var (key, value) in served.ToList())
        {
            served.Remove(key);
            result.Add(key, value);
            if (key == "info" && servers is not null)
                result.Add("servers", servers);
        }
        return result.ToJsonString(Indented) + "\n";
    }

    private static string RepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "VCare.slnx")))
            dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("VCare.slnx not found above the test output.");
    }
}
