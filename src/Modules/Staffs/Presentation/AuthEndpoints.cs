using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Options;
using Staffs.Application.Dto;
using Staffs.Application.Services.Interface;
using Staffs.Domain.Entity;
using Staffs.Infrastructure;
using VCare.SharedKernel.Results;

namespace Staffs.Presentation
{
    public static class AuthEndpoints
    {
        public static void AddAuthEndpoints(this IEndpointRouteBuilder app)
        {
            // A caller with no usable token is the normal case here: this group is
            // how they get one. The paths match the callback links AuthService builds.
            var auth = app.MapGroup("/api/auth").WithTags("Auth").AllowAnonymous();
            auth.MapPost("/login",Login).RequireRateLimiting(AuthRateLimits.SignIn)
                .Produces<LoginResponse>(StatusCodes.Status200OK);
            auth.MapPost("/refresh",Refresh).RequireRateLimiting(AuthRateLimits.SignIn)
                .Produces<LoginResponse>(StatusCodes.Status200OK);
            auth.MapPost("/logout",Logout).RequireRateLimiting(AuthRateLimits.SignIn)
                .Produces(StatusCodes.Status204NoContent);
            auth.MapGet("/verify-email",VerifyEmail).RequireRateLimiting(AuthRateLimits.SignIn)
                .Produces<string>(StatusCodes.Status200OK);
            auth.MapPost("/verify-email/resend",ResendVerificationLink).RequireRateLimiting(AuthRateLimits.SendsEmail)
                .Produces(StatusCodes.Status202Accepted);
            auth.MapPost("/forgot-password",RequestPasswordReset).RequireRateLimiting(AuthRateLimits.SendsEmail)
                .Produces(StatusCodes.Status202Accepted);
            auth.MapPost("/Reset_password",ResetPassword).RequireRateLimiting(AuthRateLimits.SignIn);
            auth.MapPost("/accept-invite",AcceptInvitation).RequireRateLimiting(AuthRateLimits.SignIn)
                .Produces(StatusCodes.Status204NoContent);
        }

        private static readonly Error NoRefreshToken =
            Error.Unauthorized("Auth.NoRefreshToken", "No refresh token was sent. Sign in again.");

        public static async Task<IResult>Login(LoginRequest request, HttpContext context,
            IStaffService staffService, IOptions<JwtSettings> jwtOptions, CancellationToken cancellationToken)
        {
            var response = await staffService.LoginStaffAsync(request.UserName,request.Password,cancellationToken);
            return response.IsFailure ? response.ToProblem() : SignedIn(context, response.Value, jwtOptions.Value);
        }

        // Rotation: the presented token is revoked and a fresh pair issued in the
        // same family. Presenting an already-rotated token kills the whole family,
        // so a failure here is 401 and the caller must log in again.
        // The web app's token is only ever its cookie and an app's only ever the
        // body: a web request with a token in its body has no token.
        public static async Task<IResult>Refresh(RefreshRequest? request, HttpContext context,
            IStaffService staffService, IOptions<JwtSettings> jwtOptions, CancellationToken cancellationToken)
        {
            var refreshToken = WebSessionCookie.IsWebClient(context.Request)
                ? WebSessionCookie.Read(context.Request)
                : request?.RefreshToken;
            if (string.IsNullOrWhiteSpace(refreshToken))
                return Result.Failure(NoRefreshToken).ToProblem();

            var response = await staffService.RefreshTokenAsync(refreshToken,cancellationToken);
            return response.IsFailure ? response.ToProblem() : SignedIn(context, response.Value, jwtOptions.Value);
        }

        public static async Task<IResult>Logout(LogoutRequest? request, HttpContext context,
            IStaffService staffService, CancellationToken cancellationToken)
        {
            if (!WebSessionCookie.IsWebClient(context.Request))
            {
                var response = await staffService.LogoutStaffAsync(request?.RefreshToken ?? string.Empty,cancellationToken);
                return response.IsFailure ? response.ToProblem() : TypedResults.NoContent();
            }

            // Signing out of the web app always leaves the browser without the
            // cookie, whether or not the token in it was still live.
            var cookie = WebSessionCookie.Read(context.Request);
            if (!string.IsNullOrWhiteSpace(cookie))
                _ = await staffService.LogoutStaffAsync(cookie, cancellationToken);
            WebSessionCookie.Clear(context.Response);
            return TypedResults.NoContent();
        }

        // The web app gets its refresh token as a cookie and never sees it; an app
        // gets it in the body. The cookie lasts as long as a session can, and the
        // server still refuses the token once it has expired or the session has
        // run out.
        private static IResult SignedIn(HttpContext context, (string AccessToken, string RefreshToken) tokens,
            JwtSettings jwt)
        {
            if (!WebSessionCookie.IsWebClient(context.Request))
                return TypedResults.Ok(new LoginResponse(tokens.AccessToken, tokens.RefreshToken));

            // At least an hour, as RefreshTokenGenerator allows a session.
            var lifetime = TimeSpan.FromHours(Math.Max(1, jwt.MaxSessionHours));
            WebSessionCookie.Write(context.Response, tokens.RefreshToken, lifetime);
            return TypedResults.Ok(new LoginResponse(tokens.AccessToken, null));
        }

        // The target of the emailed link: a GET, because the staff member arrives by browser.
        public static async Task<IResult>VerifyEmail(string email, string token, IStaffService staffService)
        {
            var response = await staffService.VerifyEmailAsync(email, token);
            return response.IsFailure ? response.ToProblem() : TypedResults.Ok("Email verified. You can now sign in.");
        }

        // For a staff member who never got the link, or whose link expired. 202
        // whether or not a link was sent, so the response gives nothing away about
        // which emails are registered.
        public static async Task<IResult>ResendVerificationLink(EmailRequest request,
            IStaffService staffService, CancellationToken cancellationToken)
        {
            var response = await staffService.ResendEmailVerificationLinkAsync(request.Email, cancellationToken);
            return response.IsFailure ? response.ToProblem() : TypedResults.Accepted((string?)null);
        }

        // 202 whether or not an account exists, like the verification resend.
        public static async Task<IResult>RequestPasswordReset(EmailRequest request, IStaffService staffService, CancellationToken cancellationToken)
        {
            var response = await staffService.RequestPasswordResetAsync(request.Email, cancellationToken);
            return response.IsFailure ? response.ToProblem() : TypedResults.Accepted((string?)null);
        }

        public static async Task<IResult>ResetPassword(ResetPasswordRequest request, IStaffService staffService)
        {
            var response = await staffService.ResetPasswordAsync(request.Email,request.Token,request.Password);
            return response.IsFailure ? response.ToProblem() : TypedResults.Ok();
        }

        // The app's accept-invite page posts the email and token from the invitation
        // link, with the password the new member of staff chose. They sign in after.
        public static async Task<IResult>AcceptInvitation(AcceptInvitationRequest request, IStaffService staffService)
        {
            var response = await staffService.AcceptInvitationAsync(request.Email,request.Token,request.Password);
            return response.IsFailure ? response.ToProblem() : TypedResults.NoContent();
        }
    }
}
