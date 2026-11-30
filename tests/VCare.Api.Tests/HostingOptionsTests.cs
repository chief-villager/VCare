using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using VCare.SharedKernel.Domain;
using Xunit;

namespace VCare.Api.Tests;

// The front-end page URLs are optional. A deployment that writes the setting with
// no value (Hosting__AcceptInvitePageUrl=) means "not set", not "a broken URL".
public class HostingOptionsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Theory]
    [InlineData("Hosting:AcceptInvitePageUrl", "")]
    [InlineData("Hosting:AcceptInvitePageUrl", " ")]
    [InlineData("Hosting:VerifyEmailPageUrl", "")]
    [InlineData("Hosting:VerifyEmailPageUrl", " ")]
    public async Task A_blank_optional_page_url_is_treated_as_unset(string key, string value)
    {
        using var configured = factory.WithWebHostBuilder(b => b.UseSetting(key, value));

        var live = await configured.CreateClient().GetAsync("/health/live");

        Assert.Equal(HttpStatusCode.OK, live.StatusCode);
        var hosting = configured.Services.GetRequiredService<IOptions<Hosting>>().Value;
        Assert.Null(key.EndsWith("AcceptInvitePageUrl") ? hosting.AcceptInvitePageUrl : hosting.VerifyEmailPageUrl);
    }

    // A value that is there but isn't a URL is still a mistake worth stopping for.
    [Theory]
    [InlineData("Hosting:AcceptInvitePageUrl")]
    [InlineData("Hosting:VerifyEmailPageUrl")]
    public void An_optional_page_url_that_is_not_a_url_stops_start_up(string key)
    {
        using var configured = factory.WithWebHostBuilder(b => b.UseSetting(key, "accept-invite"));

        // The test host can hand the start-up failure back wrapped, so look down the chain.
        var thrown = Record.Exception(() => configured.CreateClient());
        Assert.True(Chain(thrown).OfType<OptionsValidationException>().Any(), $"Expected the options to fail validation, got: {thrown}");
    }

    private static IEnumerable<Exception> Chain(Exception? exception)
    {
        for (; exception is not null; exception = exception.InnerException)
        {
            yield return exception;
            if (exception is AggregateException aggregate)
                foreach (var inner in aggregate.InnerExceptions.SelectMany(Chain))
                    yield return inner;
        }
    }
}
