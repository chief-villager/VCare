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
        var served = JsonNode.Parse(await DevelopmentClient().GetStringAsync("/openapi/v1.json"))!.AsObject();
        var path = Path.Combine(RepoRoot(), "postman", "specs", "VCare.Api | v1", "index.json");

        // The servers list differs per host; the committed one is Postman's.
        served.Remove("servers");

        if (Environment.GetEnvironmentVariable("VCARE_UPDATE_OPENAPI") == "1")
        {
            // Keeps Postman's servers, but writes over a file that no longer parses
            // (a merge conflict, say) rather than failing on it.
            var servers = (await TryReadAsync(path))?["servers"]?.DeepClone() ?? DefaultServers();
            await File.WriteAllTextAsync(path, WithServers(served, servers));
            return;
        }

        var committed = JsonNode.Parse(await File.ReadAllTextAsync(path))!.AsObject();
        committed.Remove("servers");

        Assert.True(JsonNode.DeepEquals(committed, served),
            "The API's OpenAPI document has changed. Regenerate it: " +
            "VCARE_UPDATE_OPENAPI=1 dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests");
    }

    // Success responses that really carry no body, with the reason each is allowed to say nothing.
    private static readonly Dictionary<string, string> NoBody = new()
    {
        ["PUT /api/carehome/me 200"] = "returns Ok() with no body",
        ["POST /api/auth/Reset_password 200"] = "returns Ok() with no body",
        ["PUT /api/patient/{patientId}/medication/{orderId}/status 200"] = "returns Ok() with no body",
        ["PUT /api/patient/{patientId}/careplan/{carePlanId} 200"] = "returns Ok() with no body",
        ["POST /api/patient/{patientId}/careplan 201"] = "returns Created(location) with no body; the new plan's id is the Location header",
    };

    [Fact]
    public async Task Every_route_that_returns_a_body_says_what_it_returns()
    {
        var served = JsonNode.Parse(await DevelopmentClient().GetStringAsync("/openapi/v1.json"))!.AsObject();
        var silent = new List<string>();
        foreach (var (path, item) in served["paths"]!.AsObject())
        foreach (var (method, operation) in item!.AsObject())
        foreach (var (status, response) in operation!["responses"]!.AsObject())
        {
            if (status is not ("200" or "201")) continue;
            var name = $"{method.ToUpperInvariant()} {path} {status}";
            if (NoBody.ContainsKey(name)) continue;
            if (response!["content"] is not JsonObject content || content.Count == 0) silent.Add(name);
            else if (content["application/json"] is JsonObject json && json["schema"] is null) silent.Add(name);
        }
        Assert.True(silent.Count == 0, "These say nothing about what they return:\n" + string.Join("\n", silent));
    }

    [Fact]
    public async Task Enums_are_documented_as_the_names_the_api_sends()
    {
        var served = JsonNode.Parse(await DevelopmentClient().GetStringAsync("/openapi/v1.json"))!.AsObject();
        var schemas = served["components"]!["schemas"]!.AsObject();
        var list = served["paths"]!["/api/patient"]?["get"]?["responses"]?["200"]?["content"]?["application/json"]?["schema"];
        Assert.NotNull(list);
        var item = Resolve(list!["items"] ?? list, schemas);
        var residency = Resolve(item["properties"]!["residency"]!, schemas);
        // The enum lists names, not numbers (the schema itself carries no "type").
        var names = residency["enum"]!.AsArray();
        Assert.All(names, v => Assert.Equal(JsonValueKind.String, v!.GetValueKind()));
        Assert.Contains(names, v => v!.GetValue<string>() == "Current");
    }

    // Every error leaves as problem details carrying a Module.Reason code (ToProblem).
    // Declaring that once per operation lets the generated client type `error`.
    [Fact]
    public async Task Every_operation_says_its_errors_are_problem_details_with_a_code()
    {
        var served = JsonNode.Parse(await DevelopmentClient().GetStringAsync("/openapi/v1.json"))!.AsObject();
        var schemas = served["components"]!["schemas"]!.AsObject();
        var undeclared = new List<string>();
        foreach (var (path, item) in served["paths"]!.AsObject())
        foreach (var (method, operation) in item!.AsObject())
        {
            var schema = operation!["responses"]?["default"]?["content"]?["application/problem+json"]?["schema"];
            if (schema?["$ref"]?.GetValue<string>() != "#/components/schemas/ProblemDetails")
                undeclared.Add($"{method.ToUpperInvariant()} {path}");
        }
        Assert.True(undeclared.Count == 0, "These don't declare their errors:\n" + string.Join("\n", undeclared));

        var problem = Assert.IsType<JsonObject>(schemas["ProblemDetails"]);
        Assert.Equal("string", problem["properties"]?["code"]?["type"]?.GetValue<string>());
    }

    // The modules can't see UploadPolicy, so the routes list the photo types by hand;
    // this keeps that list from drifting from what an upload may store.
    [Theory]
    [InlineData("/api/patient/{patientId}/profile-image")]
    [InlineData("/api/staff/{staffId}/profile-image")]
    public async Task Profile_image_routes_declare_every_type_an_upload_may_store(string route)
    {
        var served = JsonNode.Parse(await DevelopmentClient().GetStringAsync("/openapi/v1.json"))!.AsObject();
        var declared = served["paths"]![route]!["get"]!["responses"]!["200"]!["content"]!.AsObject()
            .Select(c => c.Key).Order().ToList();
        var allowed = VCare.Api.Services.UploadPolicy.ProfileImages.Values.Distinct().Order().ToList();
        Assert.Equal(allowed, declared);
    }

    // Follows a local $ref (and a single-entry allOf wrapper) into components.schemas.
    private static JsonNode Resolve(JsonNode node, JsonObject schemas)
    {
        while (true)
        {
            if (node["allOf"] is JsonArray { Count: 1 } all) { node = all[0]!; continue; }
            if (node["$ref"] is not JsonNode r) return node;
            node = schemas[r.GetValue<string>().Split('/').Last()]!;
        }
    }

    // The document is only mapped in Development; the shared factory runs as Testing.
    private HttpClient DevelopmentClient() =>
        factory.WithWebHostBuilder(b => b.UseEnvironment("Development")).CreateClient();

    private static async Task<JsonObject?> TryReadAsync(string path)
    {
        if (!File.Exists(path)) return null;
        try
        {
            return JsonNode.Parse(await File.ReadAllTextAsync(path)) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    // What Postman's export lists.
    private static JsonNode DefaultServers() => new JsonArray(new JsonObject { ["url"] = "https://localhost:7443/" });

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
