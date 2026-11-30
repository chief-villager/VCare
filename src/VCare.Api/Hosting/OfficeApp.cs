using Microsoft.AspNetCore.StaticFiles;

// Not VCare.Api.Hosting: that namespace would hide the Hosting settings class.
namespace VCare.Api;

/// <summary>
/// Serves the office web app (the built <c>clients/web</c>, copied to <c>wwwroot</c>)
/// from the API's own address, so the browser makes no cross-site calls: the API has
/// no CORS, and the web session's refresh cookie is SameSite=Strict. With no built
/// app in <c>wwwroot</c> (local API development, the integration tests) none of this
/// is registered and the API behaves as it always has.
/// </summary>
public static class OfficeApp
{
    private const string IndexFile = "index.html";

    // Everything the app loads comes from its own address. Styles allow inline
    // because React and the component libraries set style attributes.
    private const string ContentSecurityPolicy =
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; " +
        "frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

    // Paths that belong to the API and must never fall back to the app.
    private const string ApiAreas = "api|health|openapi|scalar";

    private static bool HasApp(WebApplication app) =>
        app.Environment.WebRootFileProvider.GetFileInfo(IndexFile).Exists;

    /// <summary>
    /// Serves <c>wwwroot</c>. Call before <c>UseAuthentication</c>: the files are public,
    /// and the static file middleware answers them before the fallback policy
    /// (a signed-in caller everywhere) is applied.
    /// </summary>
    public static WebApplication UseOfficeApp(this WebApplication app)
    {
        if (!HasApp(app)) return app;

        // On the way out, so it covers the HTML served by default files and by the
        // fallback alike. Other responses keep their headers.
        app.Use(async (context, next) =>
        {
            context.Response.OnStarting(() =>
            {
                if (context.Response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) == true)
                {
                    context.Response.Headers.ContentSecurityPolicy = ContentSecurityPolicy;
                }
                return Task.CompletedTask;
            });
            await next();
        });

        app.UseDefaultFiles();
        app.UseStaticFiles(new StaticFileOptions { OnPrepareResponse = SetCacheControl });
        return app;
    }

    // A browser asks for a page with GET (or HEAD). A fallback for every method would share
    // the route of each POST, and routing sends a request with no Content-Type (a POST with
    // no body, such as the web app's refresh) to an endpoint that takes any content type
    // rather than to one that takes JSON: the API would answer 404 on its own routes.
    private static readonly HttpMethodMetadata PageRequests = new([HttpMethods.Get, HttpMethods.Head]);

    /// <summary>
    /// Sends any other path (a deep link such as <c>/residents/3f1c</c>) to the app's
    /// <c>index.html</c>. Call after every other <c>Map…</c>. A path under the API's own
    /// prefixes is an anonymous 404 instead: it is never the app, and no HTML. Both are for
    /// GET and HEAD only; any other method answers as it would with no app.
    /// </summary>
    public static WebApplication MapOfficeAppFallback(this WebApplication app)
    {
        if (!HasApp(app)) return app;

        // Without an endpoint of its own, a mistyped API path would hit the
        // fallback policy and answer 401 instead of 404.
        app.MapFallback("/{area:regex(^(" + ApiAreas + ")$)}/{**rest}",
                () => Results.NotFound())
            .WithMetadata(PageRequests)
            .AllowAnonymous()
            .ExcludeFromDescription();

        app.MapFallbackToFile("{**path:regex(^(?!(" + ApiAreas + ")(/|$)).*$)}",
                IndexFile, new StaticFileOptions { OnPrepareResponse = SetCacheControl })
            .WithMetadata(PageRequests)
            .AllowAnonymous()
            .ExcludeFromDescription();
        return app;
    }

    // Built assets have a hash in their name, so they never change; index.html names
    // them, so it is checked on every load.
    private static void SetCacheControl(StaticFileResponseContext context)
    {
        var headers = context.Context.Response.Headers;
        if (context.Context.Request.Path.StartsWithSegments("/assets"))
        {
            headers.CacheControl = "public, max-age=31536000, immutable";
        }
        else if (context.File.Name.Equals(IndexFile, StringComparison.OrdinalIgnoreCase))
        {
            headers.CacheControl = "no-cache";
        }
    }
}
