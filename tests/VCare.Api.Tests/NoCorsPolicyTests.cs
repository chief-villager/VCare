using Xunit;

namespace VCare.Api.Tests;

// The web app's refresh cookie is read only when the request carries
// X-VCare-Client: web. A page on another site can only send that header after a
// CORS preflight says it may, so the cookie's CSRF defence depends partly on the
// API having no CORS policy (spec 5.5). This fails if one is added that would let
// such a page through.
public class NoCorsPolicyTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task A_cross_site_page_is_not_allowed_to_send_the_web_client_header_to_refresh()
    {
        using var preflight = new HttpRequestMessage(HttpMethod.Options, "/api/auth/refresh");
        preflight.Headers.Add("Origin", "https://evil.example");
        preflight.Headers.Add("Access-Control-Request-Method", "POST");
        preflight.Headers.Add("Access-Control-Request-Headers", "x-vcare-client");

        using var response = await factory.CreateClient().SendAsync(preflight);

        Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"),
            "The preflight was answered with Access-Control-Allow-Origin");
        Assert.False(response.Headers.Contains("Access-Control-Allow-Headers"),
            "The preflight was answered with Access-Control-Allow-Headers");
    }
}
