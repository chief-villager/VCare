using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace VCare.Api.Tests;

// The office web app is served from the API's own address, so the browser makes no
// cross-site calls. Anyone can fetch the app; the API behind it still needs a token.
public sealed class OfficeAppHostingTests(OfficeAppFactory factory) : IClassFixture<OfficeAppFactory>
{
    private const string ExpectedCsp =
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
        "font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

    private HttpClient Client => factory.CreateClient();

    [Fact]
    public async Task The_app_is_served_to_anyone_without_signing_in()
    {
        var response = await Client.GetAsync("/");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains("<title>VCare</title>", await response.Content.ReadAsStringAsync());
        Assert.Equal("no-cache", response.Headers.CacheControl?.ToString());
        Assert.Equal(ExpectedCsp, Assert.Single(response.Headers.GetValues("Content-Security-Policy")));
    }

    [Fact]
    public async Task A_deep_link_gets_the_app()
    {
        var response = await Client.GetAsync("/residents/3f1c");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains("<title>VCare</title>", await response.Content.ReadAsStringAsync());
        Assert.Equal(ExpectedCsp, Assert.Single(response.Headers.GetValues("Content-Security-Policy")));
    }

    [Theory]
    [InlineData("/api")]
    [InlineData("/health")]
    [InlineData("/openapi")]
    [InlineData("/scalar")]
    [InlineData("/api/")]
    [InlineData("/api/whatever")]
    [InlineData("/health/whatever")]
    [InlineData("/openapi/whatever")]
    [InlineData("/scalar/whatever")]
    public async Task A_mistyped_api_path_is_404_not_the_app(string path)
    {
        var response = await Client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.NotEqual("text/html", response.Content.Headers.ContentType?.MediaType);
    }

    // The web app's refresh and sign-out are POSTs with no body, so no Content-Type. Routing
    // sends a request with none to an endpoint that takes any content type when one shares
    // the route, so a fallback for every method would answer them instead of the API.
    [Fact]
    public async Task A_refresh_with_no_body_reaches_the_api()
    {
        var response = await Client.SendAsync(WebPost("/api/auth/refresh"));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Auth.NoRefreshToken", problem.GetProperty("code").GetString());
    }

    [Fact]
    public async Task A_sign_out_with_no_body_reaches_the_api()
    {
        var response = await Client.SendAsync(WebPost("/api/auth/logout"));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    private static HttpRequestMessage WebPost(string path)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path);
        request.Headers.Add("X-VCare-Client", "web");
        return request;
    }

    [Fact]
    public async Task Built_assets_are_cached_for_a_year()
    {
        var response = await Client.GetAsync("/assets/app.js");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("public, max-age=31536000, immutable", response.Headers.CacheControl?.ToString());
        Assert.False(response.Headers.Contains("Content-Security-Policy"));
    }

    [Fact]
    public async Task The_api_still_needs_a_token()
    {
        var response = await Client.GetAsync("/api/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Api_responses_keep_their_headers_and_get_no_csp()
    {
        var response = await Client.GetAsync("/api/me");

        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
        Assert.False(response.Headers.Contains("Content-Security-Policy"));
    }
}

// With no web root at all (local API development), the app hosting must change nothing.
public sealed class NoOfficeAppTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task The_api_still_needs_a_token()
    {
        var response = await factory.CreateClient().GetAsync("/api/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task There_is_no_app_to_serve()
    {
        var response = await factory.CreateClient().GetAsync("/");

        // As before: nothing is mapped at /, so the fallback policy asks for a token.
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.NotEqual("text/html", response.Content.Headers.ContentType?.MediaType);
    }
}

// The API with a web root holding a tiny built app.
public sealed class OfficeAppFactory : ApiFactory
{
    private readonly string webRoot = Path.Combine(Path.GetTempPath(), "vcare-web-" + Guid.NewGuid().ToString("N"));

    public OfficeAppFactory()
    {
        Directory.CreateDirectory(Path.Combine(webRoot, "assets"));
        File.WriteAllText(Path.Combine(webRoot, "index.html"), "<!doctype html><title>VCare</title>");
        File.WriteAllText(Path.Combine(webRoot, "assets", "app.js"), "console.log('vcare');");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseWebRoot(webRoot);
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && Directory.Exists(webRoot)) Directory.Delete(webRoot, recursive: true);
    }
}
