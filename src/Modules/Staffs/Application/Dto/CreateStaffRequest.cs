using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace Staffs.Application.Dto
{
    public record CreateStaffRequest(
        string FirstName,
        string LastName,
        string Email,
        string PhoneNumber,
        string Address,
        string Role,
        string Password,
        string UserName
    );

    public record UpdateStaffRequest(
        string? FirstName= null,
        string? LastName = null,
        string? Email = null,
        string? PhoneNumber = null,
        string? Address = null,
        string? Role = null
    );

    public record StaffResponse(
        Guid Id,
        string FirstName,
        string LastName,
        string Email,
        string PhoneNumber,
        string Address,
        string Role,
        bool IsActive = true
    );

    /// <summary>A member of the home as the apps list them: a name to show and no contact details.</summary>
    public record StaffListItem(Guid Id, string FirstName, string LastName, string Role, bool IsActive);

    public record DeactivateStaffRequest(string Reason);

    public record CreateStaffResponse(
        Guid Id,
        string Email,
        string Role
    );
    
}