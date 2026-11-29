namespace VCare.SharedKernel.Domain
{
    /// <summary>A stored document as a list shows it: the key to download it by and the name it was uploaded with.</summary>
    public sealed record DocumentListItem(string Key, string FileName);
}
