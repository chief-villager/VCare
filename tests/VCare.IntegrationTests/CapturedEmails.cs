using System.Collections.Concurrent;
using VCare.SharedKernel.Abstractions;
using VCare.SharedKernel.Results;
using Xunit.Sdk;

namespace VCare.IntegrationTests;

/// <summary>An email the API sent: what kind, to whom, and the link in it.</summary>
public sealed record CapturedEmail(string Kind, string To, string Url);

/// <summary>
/// Stands in for the mail server. Every email the API sends in a run is kept, so a
/// test can follow the link in it as the person who received it would.
/// </summary>
public sealed class CapturedEmails : INotification
{
    private readonly ConcurrentQueue<CapturedEmail> _sent = new();

    public IReadOnlyCollection<CapturedEmail> All => [.. _sent];

    /// <summary>The link in the latest email of this kind sent to this address.</summary>
    public string LinkFor(string to, string kind) =>
        _sent.LastOrDefault(e => e.Kind == kind && string.Equals(e.To, to, StringComparison.OrdinalIgnoreCase))?.Url
        ?? throw new XunitException($"No {kind} email was sent to {to}.");

    public Task<Result> SendEmailVerificationLinkAsync(string email, string userName, string url, CancellationToken cancellationToken) =>
        Capture("Verification", email, url);

    public Task<Result> SendPasswordResetLinkAsync(string email, string url, CancellationToken cancellationToken) =>
        Capture("PasswordReset", email, url);

    public Task<Result> SendInvitationAsync(string email, string firstName, string url, CancellationToken cancellationToken) =>
        Capture("Invitation", email, url);

    private Task<Result> Capture(string kind, string to, string url)
    {
        _sent.Enqueue(new CapturedEmail(kind, to, url));
        return Task.FromResult(Result.Success());
    }
}
