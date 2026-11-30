using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace VCare.SharedKernel.Persistence;

/// <summary>
/// For columns that hold UTC instants. SQL Server's datetime2 has no zone, so EF reads
/// the value back as <see cref="DateTimeKind.Unspecified"/> and it would be sent without
/// a "Z". Reading marks it UTC. Writing stores it unchanged: every writer stamps from
/// GetUtcNow(), and ToUniversalTime() on an unspecified value would shift it.
/// </summary>
public static class UtcDateTime
{
    public static readonly ValueConverter<DateTime, DateTime> Converter = new(
        value => value,
        value => DateTime.SpecifyKind(value, DateTimeKind.Utc));

    public static readonly ValueConverter<DateTime?, DateTime?> NullableConverter = new(
        value => value,
        value => value.HasValue ? DateTime.SpecifyKind(value.Value, DateTimeKind.Utc) : value);
}
