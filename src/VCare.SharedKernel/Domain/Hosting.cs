using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Threading.Tasks;

namespace VCare.SharedKernel.Domain
{
    public class Hosting
    {
        // The API's public address, used for links that hit the API directly
        // (email verification). Must include the scheme, or email clients won't
        // treat the link as clickable.
        [Required, Url]
        public string BaseUrl { get; set; } = default!;

        // The front-end page that asks for a new password. The reset email links
        // here with ?email=...&token=...; the page posts them, with the password
        // the user types, to POST /api/auth/Reset_password.
        [Required, Url]
        public string ResetPasswordPageUrl { get; set; } = default!;

        // Optional, and blank counts as unset (Program.cs). The front-end page
        // that confirms an email address. When set, verification emails link here
        // with ?email=...&token=..., and the page passes them on to
        // GET /api/auth/verify-email. Without it, the link goes to that endpoint
        // directly.
        [Url]
        public string? VerifyEmailPageUrl { get; set; }

        // Optional, and blank counts as unset (Program.cs). The front-end page
        // where an invited member of staff chooses their password. Invitation
        // emails link here with ?email=...&token=...;
        // the page posts them, with the password, to POST /api/auth/accept-invite.
        // Without it, staff can't be invited, only created with a password.
        [Url]
        public string? AcceptInvitePageUrl { get; set; }
    }
}
