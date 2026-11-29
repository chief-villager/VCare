using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace VCare.IntegrationTests;

// The office web app keeps its refresh token in a cookie page scripts can't read.
// The cookie is only honoured on requests that say they come from the web app,
// and a web request's token only ever comes from the cookie.
[Collection(SqlServerCollection.Name)]
public sealed class WebSessionTests(SqlServerFixture sql)
{
    private const string WebHeader = "X-VCare-Client";
    private const string CookieName = "vcare_refresh";

    [Fact]
    public async Task Signing_in_from_the_web_puts_the_refresh_token_in_a_cookie_only_the_server_can_read()
    {
        var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Web");
        using var web = WebClient();
        var login = await web.PostAsJsonAsync("/api/auth/login", new { userName = carer.UserName, password = TestHome.Password });

        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var body = await login.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(string.IsNullOrEmpty(body.GetProperty("accessToken").GetString()));
        Assert.Equal(JsonValueKind.Null, body.GetProperty("refreshToken").ValueKind);
        var cookie = Assert.Single(SetCookies(login)).ToLowerInvariant();
        Assert.Contains("vcare_refresh=", cookie);
        Assert.Contains("httponly", cookie);
        Assert.Contains("secure", cookie);
        Assert.Contains("samesite=strict", cookie);
        Assert.Contains("path=/api/auth", cookie);
        // As long as a session can last (Jwt:MaxSessionHours, 12 by default).
        Assert.Contains("max-age=43200", cookie);
    }

    [Fact]
    public async Task The_web_refreshes_with_its_cookie_and_gets_a_new_one()
    {
        var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Rotate");
        using var web = WebClient();
        var signedIn = RefreshCookie(await SignInAsync(web, carer));

        // No body at all: the browser has nothing to send but its cookie.
        var refresh = await web.PostAsync("/api/auth/refresh", null);

        Assert.Equal(HttpStatusCode.OK, refresh.StatusCode);
        var body = await refresh.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(string.IsNullOrEmpty(body.GetProperty("accessToken").GetString()));
        Assert.Equal(JsonValueKind.Null, body.GetProperty("refreshToken").ValueKind);
        Assert.NotEqual(signedIn, RefreshCookie(refresh));
    }

    [Fact]
    public async Task Without_the_web_header_the_cookie_is_ignored()
    {
        var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Headless");
        using var web = WebClient();
        var cookie = RefreshCookie(await SignInAsync(web, carer));

        using var app = AppClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh") { Content = JsonContent.Create(new { }) };
        request.Headers.Add("Cookie", $"{CookieName}={cookie}");
        var refresh = await app.SendAsync(request);

        await AssertRefusedAsync(refresh, "Auth.NoRefreshToken");
    }

    [Fact]
    public async Task With_the_web_header_a_token_in_the_body_is_ignored()
    {
        var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Bodied");
        using var app = AppClient();
        var login = await SignInAsync(app, carer);
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("refreshToken").GetString();
        Assert.False(string.IsNullOrEmpty(token));

        using var web = WebClient();
        var refresh = await web.PostAsJsonAsync("/api/auth/refresh", new { refreshToken = token });

        await AssertRefusedAsync(refresh, "Auth.NoRefreshToken");
    }

    [Fact]
    public async Task Signing_out_on_the_web_ends_the_session_and_clears_the_cookie()
    {
        var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Leaving");
        using var web = WebClient();
        var cookie = RefreshCookie(await SignInAsync(web, carer));

        var logout = await web.PostAsync("/api/auth/logout", null);

        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        var cleared = Assert.Single(SetCookies(logout)).ToLowerInvariant();
        Assert.StartsWith("vcare_refresh=;", cleared);
        Assert.Contains("expires=thu, 01 jan 1970 00:00:00 gmt", cleared);
        Assert.Contains("path=/api/auth", cleared);
        Assert.Contains("secure", cleared);
        Assert.Contains("samesite=strict", cleared);

        // The client's cookie jar dropped it, which it only does when the path matches...
        await AssertRefusedAsync(await web.PostAsync("/api/auth/refresh", null), "Auth.NoRefreshToken");

        // ...and the token it held is dead on the server too.
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh");
        request.Headers.Add("Cookie", $"{CookieName}={cookie}");
        await AssertRefusedAsync(await web.SendAsync(request), "Auth.InvalidToken");
    }

    [Fact]
    public async Task Apps_still_get_the_refresh_token_in_the_body()
    {
        var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Mobile");
        using var app = AppClient();
        var login = await SignInAsync(app, carer);

        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var body = await login.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(string.IsNullOrEmpty(body.GetProperty("refreshToken").GetString()));
        Assert.False(login.Headers.Contains("Set-Cookie"));
    }

    // Secure cookies are only kept and sent over https.
    private HttpClient WebClient()
    {
        var client = sql.Api.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
            HandleCookies = true,
        });
        client.DefaultRequestHeaders.Add(WebHeader, "web");
        return client;
    }

    // What the carer app sends: no header, and no cookie jar.
    private HttpClient AppClient() => sql.Api.CreateClient(new WebApplicationFactoryClientOptions
    {
        BaseAddress = new Uri("https://localhost"),
        HandleCookies = false,
    });

    private static Task<HttpResponseMessage> SignInAsync(HttpClient client, TestCarer carer) =>
        client.PostAsJsonAsync("/api/auth/login", new { userName = carer.UserName, password = TestHome.Password });

    private static IEnumerable<string> SetCookies(HttpResponseMessage response) =>
        response.Headers.TryGetValues("Set-Cookie", out var values) ? values : [];

    private static string RefreshCookie(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var header = Assert.Single(SetCookies(response), h => h.StartsWith($"{CookieName}=", StringComparison.Ordinal));
        var value = header[(CookieName.Length + 1)..header.IndexOf(';')];
        Assert.NotEmpty(value);
        return value;
    }

    private static async Task AssertRefusedAsync(HttpResponseMessage response, string code)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(code, problem.GetProperty("code").GetString());
    }
}
