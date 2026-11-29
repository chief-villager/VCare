using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Notifications.Application.Contract;
using VCare.SharedKernel.Abstractions;
using VCare.SharedKernel.Results;

namespace Notifications.Application
{
    internal class NotificationService(ISmtpEmailSender emailSender) : INotification
    {
        public async Task<Result> SendEmailVerificationLinkAsync(string email, string userName, string url, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(url))
            {
                return Result.Failure(new Error("400","Email and link are required", ErrorKind.Validation));
            }

            var body = $"""
                <p>Welcome to VCare.</p>
                <p>Verify your email address to activate your account:</p>
                <p><a href="{url}">Verify my email</a></p>
                <p>If you didn't create this account, you can ignore this message.</p>
                """;
            await emailSender.SendAsync(email,"Verify your VCare email",body,cancellationToken);
            return Result.Success();
        }

        public async Task<Result> SendPasswordResetLinkAsync(string email, string url, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(url))
            {
                return Result.Failure(new Error("400","Email and link are required", ErrorKind.Validation));
            }

            var body = $"""
                <p>We received a request to reset your VCare password.</p>
                <p><a href="{url}">Reset my password</a></p>
                <p>If you didn't request to change your password, you can ignore this message.</p>
                """;
            await emailSender.SendAsync(email,"Reset your VCare password",body,cancellationToken);
            return Result.Success();
        }

        public async Task<Result> SendInvitationAsync(string email, string firstName, string userName, string url, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(url))
            {
                return Result.Failure(new Error("400","Email and link are required", ErrorKind.Validation));
            }

            // Sign-in is by username, so the email has to say what it is. The name and
            // the username are whatever the admin typed, so both are encoded before
            // they go into the HTML.
            var body = $"""
                <p>Hello {WebUtility.HtmlEncode(firstName)},</p>
                <p>You've been added to VCare. Choose your password to activate your account:</p>
                <p><a href="{url}">Set my password</a></p>
                <p>Your username is <b>{WebUtility.HtmlEncode(userName)}</b>. You'll sign in with it and the password you choose.</p>
                <p>The link works once. If you weren't expecting this, you can ignore this message.</p>
                """;
            await emailSender.SendAsync(email,"You're invited to VCare",body,cancellationToken);
            return Result.Success();
        }
    }
}