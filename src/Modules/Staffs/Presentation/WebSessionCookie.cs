using Microsoft.AspNetCore.Http;

namespace Staffs.Presentation
{
    /// <summary>
    /// Where the office web app's refresh token lives: a cookie page scripts can't
    /// read, sent only to the auth routes. It is used only when the request carries
    /// <c>X-VCare-Client: web</c>. The API has no CORS, so a page on another site
    /// can't send that header; with SameSite=Strict, that is what stops a forged
    /// cross-site request riding on the cookie.
    /// </summary>
    public static class WebSessionCookie
    {
        public const string ClientHeader = "X-VCare-Client";
        public const string ClientHeaderValue = "web";
        public const string CookieName = "vcare_refresh";

        private const string Path = "/api/auth";

        public static bool IsWebClient(HttpRequest request) =>
            request.Headers[ClientHeader] == ClientHeaderValue;

        public static void Write(HttpResponse response, string refreshToken, TimeSpan lifetime) =>
            response.Cookies.Append(CookieName, refreshToken, Options(lifetime));

        public static string? Read(HttpRequest request) => request.Cookies[CookieName];

        // A browser only overwrites a cookie with one of the same name and path, and
        // never a Secure cookie with one that isn't: the expired copy that clears it
        // carries the same options it was written with.
        public static void Clear(HttpResponse response) => response.Cookies.Delete(CookieName, Options(maxAge: null));

        private static CookieOptions Options(TimeSpan? maxAge) => new()
        {
            HttpOnly = true,
            Secure = true,
            SameSite = SameSiteMode.Strict,
            Path = Path,
            MaxAge = maxAge,
            IsEssential = true,
        };
    }
}
