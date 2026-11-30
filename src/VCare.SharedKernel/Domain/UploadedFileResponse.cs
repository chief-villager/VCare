namespace VCare.SharedKernel.Domain
{
    /// <summary>What an upload answers with: the key to download the file by.</summary>
    public sealed record UploadedFileResponse(string Key);
}
