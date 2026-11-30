using VCare.SharedKernel.Results;

namespace Staffs.Domain.Errors;

// Public so the host's registration endpoint, which spans two modules, refuses
// with the same error this module would.
public static class StaffErrors
{
    public static readonly Error NotFound =
        Error.NotFound("Staffs.NotFound", "Staff not found.");

    // The query filter already hides other homes' staff; this is the backstop.
    public static readonly Error OtherCareHome =
        Error.Forbidden("Staffs.OtherCareHome", "This member of staff belongs to another care home.");

    // One message for every way a login can fail. Naming which half was wrong
    // tells a probing client whether the username exists.
    public static readonly Error InvalidLogin =
        Error.Unauthorized("Auth.InvalidCredentials", "invalid login credentials");

    // Only ever returned after the password has checked out.
    public static readonly Error EmailNotConfirmed =
        Error.Forbidden("Auth.EmailNotConfirmed",
            "Your email address isn't verified yet. Use the verification link we sent to your email, or request a new link.");

    // Same message whether the email is unknown or the token is wrong, so this
    // endpoint can't be used to find out which emails are registered.
    public static readonly Error InvalidVerificationLink =
        Error.Validation("Auth.InvalidVerificationLink",
            "This verification link is invalid or has expired. Request a new link and try again.");

    // Same message for an unknown email, a deactivated account, and a token that is
    // wrong, used or stale, so the endpoint can't be used to find out who works where.
    public static readonly Error InvalidInvitation =
        Error.Validation("Auth.InvalidInvitation", "This invitation link is invalid or has already been used.");

    public static readonly Error InvitationsNotConfigured =
        Error.Validation("Staffs.InvitationsNotConfigured", "Set Hosting:AcceptInvitePageUrl to invite staff.");

    public static readonly Error PasswordRequired =
        Error.Validation("Staffs.PasswordRequired", "The first admin chooses their password when the home registers.");
}
