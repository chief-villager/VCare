namespace src.Modules.CareHomes.Application.Contract.Dto
{
    /// <summary>A care home as its own staff see it. TimeZoneId is the IANA zone every time on screen is shown in.</summary>
    public sealed record CareHomeResponse(Guid Id, string Name, string Address, string Email, string TimeZoneId);
}
