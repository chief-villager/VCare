using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace Staffs.Application.Dto
{
    // Without a password, the staff member is invited by email to choose their own.
    // Last, so it can default: the contract then shows it as optional.
    public record CreateStaffRequest(
        string FirstName,
        string LastName,
        string Email,
        string PhoneNumber,
        string Address,
        string Role,
        string UserName,
        string? Password = null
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
        bool IsActive = true,
        bool HasPhoto = false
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