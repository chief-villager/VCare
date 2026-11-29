using System.Collections.Concurrent;
using VCare.Api.Services;
using VCare.SharedKernel.Abstractions;
using VCare.SharedKernel.Results;

namespace VCare.IntegrationTests;

/// <summary>
/// Stands in for the S3 bucket. Keys are built as <c>DocumentService</c> builds them and the same
/// <see cref="UploadPolicy"/> decides which files are accepted, so a type the real service refuses is refused here.
/// </summary>
public sealed class InMemoryDocuments : IDocumentService
{
    private readonly ConcurrentDictionary<string, (byte[] Bytes, string ContentType)> _objects = new();

    public Task<Result<string>> WritingAnObjectAsync(string bucketName, Stream content, string fileName, string contentType, string careHomeId, CancellationToken cancellationToken = default) =>
        StoreAsync(content, fileName, UploadPolicy.Documents, careHomeId, "documents", cancellationToken);

    public Task<Result<string>> UploadProfileImageAsync(string bucketName, Stream content, string fileName, string contentType, string careHomeId, CancellationToken cancellationToken = default) =>
        StoreAsync(content, fileName, UploadPolicy.ProfileImages, careHomeId, "profiles", cancellationToken);

    public Task<(Stream Content, string ContentType)> GetObjectAsync(string objectKey, string sourceBucket, CancellationToken cancellationToken = default) => Read(objectKey);

    public Task<(Stream Content, string ContentType)> GetProfileImageAsync(string objectKey, string sourceBucket, CancellationToken cancellationToken = default) => Read(objectKey);

    private Task<(Stream Content, string ContentType)> Read(string key)
    {
        var (bytes, contentType) = _objects[key];
        return Task.FromResult<(Stream, string)>((new MemoryStream(bytes), contentType));
    }

    private async Task<Result<string>> StoreAsync(Stream content, string fileName, IReadOnlyDictionary<string, string> allowed,
        string careHomeId, string folder, CancellationToken cancellationToken)
    {
        var safeName = Path.GetFileName(fileName).Trim();
        var contentType = UploadPolicy.ContentTypeFor(safeName, allowed);
        if (contentType.IsFailure)
            return Result.Failure<string>(contentType.Error);
        using var copy = new MemoryStream();
        await content.CopyToAsync(copy, cancellationToken);
        var key = $"{careHomeId}/{folder}/{Guid.NewGuid():N}_{safeName}";
        _objects[key] = (copy.ToArray(), contentType.Value);
        return Result.Success(key);
    }
}
