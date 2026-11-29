using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.VisualBasic;
using Staffs.Application.Abstraction;
using Staffs.Application.Dto;
using Staffs.Application.Services.Interface;
using Staffs.Domain.Entity;
using Staffs.Infrastructure;
using VCare.SharedKernel.Abstractions;
using Staffs.Domain.Errors;
using VCare.SharedKernel.Results;
using Staffs.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VCare.SharedKernel.Domain;

namespace Staffs.Application.Services
{
    internal class StaffService (
        IStaffRepository staffRepository, 
        IAuthService authService, 
        ICurrentUser currentUser,
        IDocumentService documentService, IOptions<StorageEntity> options,
        INotification notification,
        IOptions<Hosting> hosting,
        ILogger<StaffService> logger) : IStaffService
    {
        //move this to congiguration file later.

        public  async Task<Result<string>> UploadStaffDocumentAsync(StaffId staffId, IFormFile formFile,string fileName, CancellationToken cancellationToken)
        {
            if(fileName == null || fileName.Trim().Length == 0)
            {
                return Result.Failure<string>(new Error("400", "File name is required", ErrorKind.Validation));
            }
            var staff = await staffRepository.GetByIdAsync(staffId, cancellationToken);
            if (staff is null)
            {
                return Result.Failure<string>(new Error("404", "Staff not found", ErrorKind.NotFound));
            }
            if(currentUser.CareHomeId != staff.CareHomeId.Value)
            {
                return Result.Failure<string>(new Error("403", "You are not authorized to upload documents for this staff", ErrorKind.Forbidden));
            }
            if (formFile.Length <= 0)
            {
                return Result.Failure<string>(new Error("400", "The uploaded file is empty.", ErrorKind.Validation));
            }
            await using var content = formFile.OpenReadStream();
            var key = await documentService.WritingAnObjectAsync(options.Value.BucketName, content, formFile.FileName,
                formFile.ContentType, currentUser.CareHomeId.ToString(), cancellationToken);
            if (key.IsFailure)
            {
                return Result.Failure<string>(key.Error);
            }
            var documentResult = staff.AddDocument(fileName, key.Value);
            if (documentResult.IsFailure)
            {
                return Result.Failure<string>(documentResult.Error);
            }
            await staffRepository.SaveChangesAsync(cancellationToken);
            return Result.Success(key.Value);
        }

            
        public async Task<Result<string>> UploadProfileImageForStaffAsync(StaffId staffId, IFormFile formFile, CancellationToken cancellationToken)
        {
            if (formFile.Length <= 0)
            {
                return Result.Failure<string>(new Error("400", "The uploaded file is empty.", ErrorKind.Validation));
            }
            var staff = await staffRepository.GetByIdAsync(staffId, cancellationToken);
            if (staff is null)
            {
                return Result.Failure<string>(new Error("404", "Staff not found", ErrorKind.NotFound));
            }
            if (currentUser.CareHomeId != staff.CareHomeId.Value)
            {
                return Result.Failure<string>(new Error("403", "You are not authorized to upload profile image for this staff", ErrorKind.Forbidden));
            }
            await using var content = formFile.OpenReadStream();
            var key = await documentService.UploadProfileImageAsync(options.Value.BucketName, content, formFile.FileName,
                formFile.ContentType, currentUser.CareHomeId.ToString(), cancellationToken);
            if (key.IsFailure)
            {
                return key;
            }
            var updated = staff.UpdateProfilePicture(key.Value);
            if (updated.IsFailure)
            {
                return Result.Failure<string>(updated.Error);
            }
            await staffRepository.SaveChangesAsync(cancellationToken);
            return key;
        }

        public async Task<Result<(Stream Content, string ContentType)>> GetStaffDocumentsAsync(StaffId staffId, string key, CancellationToken cancellationToken)
        {
            var staff = await staffRepository.GetByIdAsync(staffId, cancellationToken);

            if (staff is null)
            {
                return Result.Failure<(Stream Content, string ContentType)>(new Error("404", "Staff not found", ErrorKind.NotFound));
            }

            if (currentUser.CareHomeId != staff.CareHomeId.Value)
            {
                return Result.Failure<(Stream Content, string ContentType)>(new Error("403", "You are not authorized to view documents for this staff", ErrorKind.Forbidden));
            }

            // The key comes from the client. Checking only that the staff member is
            // ours and then fetching any key handed over other homes' files, or
            // residents' records, to anyone holding a key. Only this staff member's
            // own documents and profile image may come back.
            if (string.IsNullOrWhiteSpace(key) || !await staffRepository.OwnsStorageKeyAsync(staffId, key, cancellationToken))
            {
                return Result.Failure<(Stream Content, string ContentType)>(Error.NotFound("Staffs.DocumentNotFound", "Document not found."));
            }
            var document = await documentService.GetObjectAsync(objectKey: key, sourceBucket: options.Value.BucketName, cancellationToken);
            return Result.Success(document);
        }
        
        public async Task<IReadOnlyList<StaffListItem>> ListStaffAsync(CancellationToken cancellationToken)
        {
            var staff = await staffRepository.ListAsync(new CareHomeId(currentUser.CareHomeId), cancellationToken);
            return [.. staff.Select(s => new StaffListItem(s.Id.Value, s.FirstName, s.LastName, s.Role, s.IsActive))];
        }

        public async Task<Result<(Stream Content, string ContentType)>> GetProfileImageAsync(StaffId staffId, CancellationToken cancellationToken)
        {
            var staff = await staffRepository.GetByIdAsync(staffId, cancellationToken);
            if (staff is null)
            {
                return Result.Failure<(Stream Content, string ContentType)>(new Error("404", "Staff not found", ErrorKind.NotFound));
            }
            if (currentUser.CareHomeId != staff.CareHomeId.Value)
            {
                return Result.Failure<(Stream Content, string ContentType)>(new Error("403", "You are not authorized to view this staff member's photo", ErrorKind.Forbidden));
            }
            if (staff.ProfilePictureUrl is null)
            {
                return Result.Failure<(Stream Content, string ContentType)>(Error.NotFound("Staffs.NoPhoto", "This member of staff has no photo."));
            }
            return Result.Success(await documentService.GetProfileImageAsync(staff.ProfilePictureUrl, options.Value.BucketName, cancellationToken));
        }

        public async Task<Result<IReadOnlyList<DocumentListItem>>> ListDocumentsAsync(StaffId staffId, CancellationToken cancellationToken)
        {
            var staff = await staffRepository.GetByIdAsync(staffId, cancellationToken);
            if (staff is null)
            {
                return Result.Failure<IReadOnlyList<DocumentListItem>>(new Error("404", "Staff not found", ErrorKind.NotFound));
            }
            if (currentUser.CareHomeId != staff.CareHomeId.Value)
            {
                return Result.Failure<IReadOnlyList<DocumentListItem>>(new Error("403", "You are not authorized to view documents for this staff", ErrorKind.Forbidden));
            }
            return Result.Success(await staffRepository.ListDocumentsAsync(staffId, cancellationToken));
        }

        public async Task<Result<StaffResponse>> GetStaffByIdAsync(StaffId id, CancellationToken cancellationToken)
        {
            var result = await staffRepository.GetByIdAsync(id, cancellationToken);
            if (result is null)
            {
                return Result.Failure<StaffResponse>(StaffErrors.NotFound);
            }
            return Result.Success(new StaffResponse(
                Id: result.Id.Value,
                FirstName: result.FirstName,
                LastName: result.LastName,
                Email: result.Email,
                PhoneNumber: result.PhoneNumber,
                Address: result.Address,
                Role: result.Role,
                IsActive: result.IsActive,
                HasPhoto: result.ProfilePictureUrl is not null
            ));
        }

        // New staff belong to the care home of the caller creating them. Without a
        // password they are invited to choose their own.
        public async Task<Result<CreateStaffResponse>> CreateStaffAsync(CreateStaffRequest staffRequest, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrWhiteSpace(staffRequest.Password))
            {
                return await CreateAsync(currentUser.CareHomeId, staffRequest, staffRequest.Password, invite: false, cancellationToken);
            }

            // Checked before anything is written: an account whose invitation can't
            // be sent is one nobody can ever sign into.
            if (string.IsNullOrWhiteSpace(hosting.Value.AcceptInvitePageUrl))
            {
                return Result.Failure<CreateStaffResponse>(StaffErrors.InvitationsNotConfigured);
            }
            return await CreateAsync(currentUser.CareHomeId, staffRequest, GeneratePassword(), invite: true, cancellationToken);
        }

        // Registration's check before it writes anything, so it refuses what
        // CreateStaffForCareHomeAsync would: the first admin needs a password.
        public async Task<Result> ValidateNewStaffAsync(CreateStaffRequest staffRequest)
        {
            if (string.IsNullOrWhiteSpace(staffRequest.Password))
            {
                return Result.Failure(StaffErrors.PasswordRequired);
            }
            return await authService.ValidateNewUserAsync(staffRequest.UserName, staffRequest.Email,
                staffRequest.Password, staffRequest.Role);
        }

        // The registration endpoint refuses a missing password before it creates the
        // home; this is the backstop.
        public async Task<Result<CreateStaffResponse>> CreateStaffForCareHomeAsync(Guid careHomeId, CreateStaffRequest staffRequest, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(staffRequest.Password))
            {
                return Result.Failure<CreateStaffResponse>(StaffErrors.PasswordRequired);
            }
            return await CreateAsync(careHomeId, staffRequest, staffRequest.Password, invite: false, cancellationToken);
        }

        private async Task<Result<CreateStaffResponse>> CreateAsync(Guid careHomeId, CreateStaffRequest staffRequest,
            string password, bool invite, CancellationToken cancellationToken)
        {
            if (careHomeId == Guid.Empty)
            {
                return Result.Failure<CreateStaffResponse>(Error.Forbidden("Staffs.NoCareHome", "A care home is required to create staff"));
            }
            var staff = Staff.Create(staffRequest.FirstName, staffRequest.LastName,
            staffRequest.Email, staffRequest.PhoneNumber, staffRequest.Role, staffRequest.Address, staffRequest.UserName, careHomeId);
            if (staff is null)
            {
                return Result.Failure<CreateStaffResponse>("Failed to create staff");
            }
            
            // The Identity user goes first and commits on its own. Tracking the Staff
            // only afterwards keeps its insert inside the transaction
            // CommitandSaveAsync opens; Identity's save would otherwise commit it early.
            var result = await authService.CreateApplicationUser( staff.Id.Value, staffRequest.UserName,
            staffRequest.Email, password, staffRequest.PhoneNumber, staffRequest.Role, careHomeId);
            if (result.IsFailure)
            {
                return Result.Failure<CreateStaffResponse>(result.Error);
            }
            await staffRepository.AddAsync(staff, cancellationToken);
            await staffRepository.CommitandSaveAsync(cancellationToken);

            // Sent only once the staff member is saved, and outside the transaction,
            // so a slow or failing mail server can't hold or roll back the insert.
            // Accepting the invitation confirms the email, so it replaces the
            // verification link.
            if (invite)
            {
                await SendInvitationAsync(staffRequest.Email, staffRequest.FirstName, staffRequest.UserName, cancellationToken);
            }
            else
            {
                await SendEmailVerificationLinkAsync(staffRequest.Email, staffRequest.UserName, cancellationToken);
            }
            return Result.Success(new CreateStaffResponse(
                staff.Id.Value,
                staff.Email,
                staff.Role
            ));
        }

        public async Task<Result> UpdateStaffAsync(StaffId staffId,UpdateStaffRequest staff, CancellationToken cancellationToken)
        {
            var existingStaff = await staffRepository.GetByIdAsync( staffId, cancellationToken);
            if (existingStaff is null)
            {
                return Result.Failure(StaffErrors.NotFound);
            }

            // Any text used to be accepted as a role, and the change stopped at this
            // record: sign-in kept the old role, so a demoted admin stayed an admin.
            string? newRole = null;
            if (!string.IsNullOrWhiteSpace(staff.Role))
            {
                newRole = Staff.CanonicalRole(staff.Role);
                if (newRole is null)
                {
                    return Result.Failure(InvalidRole);
                }
                if (newRole == existingStaff.Role)
                {
                    newRole = null;
                }
            }
            if (newRole is not null && existingStaff.Role == nameof(Staffs.Domain.RoleEnum.Admin) && await IsLastActiveAdminAsync(existingStaff, cancellationToken))
            {
                return Result.Failure(LastAdmin);
            }
            var newEmail = !string.IsNullOrWhiteSpace(staff.Email)
                && !string.Equals(staff.Email.Trim(), existingStaff.Email, StringComparison.OrdinalIgnoreCase)
                ? staff.Email.Trim()
                : null;

            // The sign-in record first: if it refuses (the email is taken), nothing
            // here has changed, and the two never disagree about who this is.
            if (newEmail is not null)
            {
                var email = await authService.ChangeEmailAsync(staffId.Value, newEmail, cancellationToken);
                if (email.IsFailure)
                {
                    return email;
                }
            }
            if (newRole is not null)
            {
                var role = await authService.ChangeRoleAsync(staffId.Value, newRole, cancellationToken);
                if (role.IsFailure)
                {
                    return role;
                }
            }

            existingStaff.Update(staff.FirstName, staff.LastName, newEmail, staff.PhoneNumber, newRole, staff.Address);
            staffRepository.Update(existingStaff);
            await staffRepository.SaveChangesAsync(cancellationToken);

            // The new address has to be confirmed before it can be used to sign in.
            if (newEmail is not null)
            {
                await SendEmailVerificationLinkAsync(newEmail, existingStaff.UserName, cancellationToken);
            }
            return Result.Success();
        }

        public async Task<Result> DeactivateStaffAsync(StaffId staffId, DeactivateStaffRequest request, CancellationToken cancellationToken)
        {
            var staff = await staffRepository.GetByIdAsync(staffId, cancellationToken);
            if (staff is null)
            {
                return Result.Failure(StaffErrors.NotFound);
            }
            if (staffId.Value == currentUser.UserId)
            {
                return Result.Failure(Error.Conflict("Staffs.CannotDeactivateSelf", "You cannot deactivate your own account."));
            }
            if (staff.Role == nameof(Staffs.Domain.RoleEnum.Admin) && await IsLastActiveAdminAsync(staff, cancellationToken))
            {
                return Result.Failure(LastAdmin);
            }

            // Checked in memory first, then sign-in is closed, then the record is
            // saved: if the save fails the staff member can no longer sign in, which
            // is the safe way round.
            var deactivated = staff.Deactivate(currentUser.UserId, request.Reason, DateTime.Now);
            if (deactivated.IsFailure)
            {
                return deactivated;
            }
            var signIn = await authService.DeactivateAsync(staffId.Value, cancellationToken);
            if (signIn.IsFailure)
            {
                return signIn;
            }
            await staffRepository.SaveChangesAsync(cancellationToken);
            return Result.Success();
        }

        public async Task<Result> ReactivateStaffAsync(StaffId staffId, CancellationToken cancellationToken)
        {
            var staff = await staffRepository.GetByIdAsync(staffId, cancellationToken);
            if (staff is null)
            {
                return Result.Failure(StaffErrors.NotFound);
            }
            var reactivated = staff.Reactivate(DateTime.Now);
            if (reactivated.IsFailure)
            {
                return reactivated;
            }
            var signIn = await authService.ReactivateAsync(staffId.Value, cancellationToken);
            if (signIn.IsFailure)
            {
                return signIn;
            }
            await staffRepository.SaveChangesAsync(cancellationToken);
            return Result.Success();
        }

        // A care home always keeps one active admin: without one, nobody can add
        // staff, change roles or undo this.
        private async Task<bool> IsLastActiveAdminAsync(Staff staff, CancellationToken cancellationToken) =>
            staff.IsActive && await staffRepository.CountActiveAdminsAsync(cancellationToken) <= 1;

        private static readonly Error InvalidRole = Error.Validation("Staffs.InvalidRole", "The role must be Admin or Carer.");

        private static readonly Error LastAdmin = Error.Conflict("Staffs.LastAdmin",
            "This is the care home's only active admin. Make someone else an admin first.");

        public async Task<Result<(string AccessToken, string RefreshToken)>> LoginStaffAsync( string userName, string password, CancellationToken token)
        {
            if (string.IsNullOrWhiteSpace(userName))
            {
                return Result.Failure<(string, string)>(StaffErrors.InvalidLogin);
            }
            if (string.IsNullOrWhiteSpace(password))
            {
                return Result.Failure<(string, string)>(StaffErrors.InvalidLogin);
            }

            // No staff lookup first. Staffs sits behind a care-home query filter and
            // the caller is unauthenticated here, so that filter matches nothing and
            // turned every login into "invalid credentials". AuthService reads the
            // identity and care home off the stored user instead.
            // An unverified email is refused with EmailNotConfirmed, which tells the
            // staff member to use the link sent when their account was created or to
            // request a new one. Nothing is sent from here.
            return await authService.LoginAsync(userName, password, token);
        }

        public async Task<Result<(string AccessToken, string RefreshToken)>> RefreshTokenAsync(string refreshToken, CancellationToken token)
        {
            return await authService.RefreshAsync(refreshToken, token);
        }

        public async Task<Result> LogoutStaffAsync(string refreshToken, CancellationToken token)
        {
            return await authService.LogoutAsync(refreshToken, token);
        }

        // Sends the same email as account creation. Always succeeds for a
        // well-formed email, whether or not an account exists or is already
        // verified, so the endpoint reveals nothing about which emails are
        // registered. The link itself only ever goes by email.
        public async Task<Result> ResendEmailVerificationLinkAsync(string email, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(email))
            {
                return Result.Failure(Error.Validation("Auth.EmailRequired", "Email is required"));
            }
            if (!await authService.NeedsEmailVerificationAsync(email))
            {
                return Result.Success();
            }
            var user = await authService.GetApplicationUserByEmailAsync(email, cancellationToken);
            if (user.IsSuccess)
            {
                await SendEmailVerificationLinkAsync(user.Value.Email, user.Value.UserName, cancellationToken);
            }
            return Result.Success();
        }

        // Sent straight to the notification service, not queued. A failure is
        // logged rather than returned: the account already exists, and the staff
        // member can ask for the link again through the resend endpoint.
        private async Task SendEmailVerificationLinkAsync(string email, string userName, CancellationToken cancellationToken)
        {
            var link = await authService.GenerateEmailVerificationLinkAsync(email);
            if (link.IsFailure)
            {
                logger.LogWarning("Could not build an email verification link for {UserName}: {Error}", userName, link.Error.Description);
                return;
            }
            try
            {
                var sent = await notification.SendEmailVerificationLinkAsync(email, userName, link.Value, cancellationToken);
                if (sent.IsFailure)
                {
                    logger.LogWarning("The email verification link for {UserName} was not sent: {Error}", userName, sent.Error.Description);
                }
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Sending the email verification link for {UserName} failed.", userName);
            }
        }

        // Like the verification link, a failure is logged rather than returned: the
        // account already exists.
        private async Task SendInvitationAsync(string email, string firstName, string userName, CancellationToken cancellationToken)
        {
            var link = await authService.GenerateInvitationLinkAsync(email);
            if (link.IsFailure)
            {
                logger.LogWarning("Could not build an invitation link for {UserName}: {Error}", userName, link.Error.Description);
                return;
            }
            try
            {
                var sent = await notification.SendInvitationAsync(email, firstName, userName, link.Value, cancellationToken);
                if (sent.IsFailure)
                {
                    logger.LogWarning("The invitation for {UserName} was not sent: {Error}", userName, sent.Error.Description);
                }
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Sending the invitation for {UserName} failed.", userName);
            }
        }

        // Stands in for the password of someone invited, until they choose their own.
        // Nobody ever sees it. It meets the password policy: 32 characters with at
        // least one of each kind the policy asks for.
        private static string GeneratePassword()
        {
            const string upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
            const string lower = "abcdefghijklmnopqrstuvwxyz";
            const string digits = "0123456789";
            const string symbols = "!@#$%^&*()-_=+[]{}?";
            Span<char> password = stackalloc char[32];
            password[0] = upper[RandomNumberGenerator.GetInt32(upper.Length)];
            password[1] = lower[RandomNumberGenerator.GetInt32(lower.Length)];
            password[2] = digits[RandomNumberGenerator.GetInt32(digits.Length)];
            password[3] = symbols[RandomNumberGenerator.GetInt32(symbols.Length)];
            RandomNumberGenerator.GetItems<char>(upper + lower + digits + symbols, password[4..]);
            RandomNumberGenerator.Shuffle(password);
            return new string(password);
        }

        public async Task<Result> AcceptInvitationAsync(string email, string token, string password)
        {
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(token))
            {
                return Result.Failure(StaffErrors.InvalidInvitation);
            }
            if (string.IsNullOrWhiteSpace(password))
            {
                return Result.Failure(Error.Validation("Auth.PasswordRejected", "Choose a password."));
            }
            return await authService.AcceptInvitationAsync(email, token, password);
        }

        public async Task<Result> VerifyEmailAsync(string email, string token)
        {
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(token))
            {
                return Result.Failure(StaffErrors.InvalidVerificationLink);
            }
            return await authService.VerifyEmailAsync(email, token);
        }

        public async Task<Result> RequestPasswordResetAsync(string email, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(email))
            {
                return Result.Failure("Email is required");
            }
            var callbackUrl =  await authService.GetPasswordResetcode(email);
            if (callbackUrl.IsFailure)
            {
                return Result.Failure(callbackUrl.Error);
            }

            // Every well-formed request gets the same answer, whether or not there was
            // an account to send to and whether or not the mail server took it:
            // "Invalid user" here told anyone which emails belong to staff. The staff
            // member who gets no email asks again.
            if (callbackUrl.Value is null)
            {
                return Result.Success();
            }
            try
            {
                var sent = await notification.SendPasswordResetLinkAsync(email, callbackUrl.Value, cancellationToken);
                if (sent.IsFailure)
                {
                    logger.LogWarning("A password reset link was not sent: {Error}", sent.Error.Description);
                }
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Sending a password reset link failed.");
            }
            return Result.Success();
        }

        public async Task<Result<bool>> ResetPasswordAsync(string email, string token, string password)
        {
            if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(token))
            {
                return Result.Failure<bool>("Invalid password reset link");
            }
            if (string.IsNullOrWhiteSpace(password))
            {
                return Result.Failure<bool>("Password is required");
            }
            return await authService.ResetPasswordAsync(password, email, token);
        }
    }
   
}