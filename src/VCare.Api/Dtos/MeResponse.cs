using src.Modules.CareHomes.Application.Contract.Dto;

namespace VCare.Api.Dtos;

/// <summary>Who is signed in, their role, and their care home (whose time zone every time on screen is shown in).</summary>
public sealed record MeResponse(Guid StaffId, string FirstName, string LastName, string Role, CareHomeResponse CareHome);
