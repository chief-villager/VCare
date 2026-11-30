using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Staffs.Application.Dto;
using Staffs.Application.Services.Interface;
using VCare.SharedKernel.Abstractions;
using VCare.SharedKernel.Domain;
using VCare.SharedKernel.Results;

namespace Staffs.Presentation
{
    public static class StaffEndpoints
    {
        public static void AddStaffEndpoints(this IEndpointRouteBuilder app)
        {
            // New staff join the care home on the caller's token, so every route
            // here needs an authenticated caller to be scoped correctly.
            var staff = app.MapGroup("/api/staff").WithTags("Staff").RequireAuthorization();
            staff.MapPost("/",CreateStaff).RequireAuthorization("Admin_Role")
                .Produces<CreateStaffResponse>(StatusCodes.Status201Created);
            // Names only, for the MAR chart and the witness picker.
            staff.MapGet("/",ListStaff).RequireAuthorization("Admin_Or_Carer")
                .Produces<IReadOnlyList<StaffListItem>>(StatusCodes.Status200OK);
            staff.MapGet("/{staffId:Guid}",GetStaff).RequireAuthorization("Admin_Or_Carer")
                .Produces<StaffResponse>(StatusCodes.Status200OK);
            staff.MapPut("/{staffId:Guid}",UpdateStaff).RequireAuthorization("Admin_Role")
                .Produces(StatusCodes.Status204NoContent);
            // Bearer-token callers only, so no antiforgery token (see PatientEndpoint).
            staff.MapPost("/{staffId:Guid}/document",UploadStaffDocument).RequireAuthorization("Admin_Role").DisableAntiforgery()
                .Produces<UploadedFileResponse>(StatusCodes.Status200OK);
            staff.MapPost("/{staffId:Guid}/profile-image",UploadProfileImageForStaff).RequireAuthorization("Admin_Role").DisableAntiforgery()
                .Produces<UploadedFileResponse>(StatusCodes.Status200OK);
            staff.MapGet("/{staffId:Guid}/document",GetStaffDocument).RequireAuthorization("Admin_Role")
                .Produces<Stream>(StatusCodes.Status200OK, contentType: "application/octet-stream");
            // Carers see colleagues' photos on the MAR chart and the witness picker; the HR documents stay admin-only.
            staff.MapGet("/{staffId:Guid}/profile-image",GetStaffProfileImage).RequireAuthorization("Admin_Or_Carer")
                .Produces<Stream>(StatusCodes.Status200OK, contentType: "image/jpeg", additionalContentTypes: ["image/png", "image/webp", "image/heic"]);
            staff.MapGet("/{staffId:Guid}/documents",ListStaffDocuments).RequireAuthorization("Admin_Role")
                .Produces<IReadOnlyList<DocumentListItem>>(StatusCodes.Status200OK);
            // For someone who leaves or is suspended. Their records keep their name.
            staff.MapPost("/{staffId:Guid}/deactivate",DeactivateStaff).RequireAuthorization("Admin_Role")
                .Produces(StatusCodes.Status204NoContent);
            staff.MapPost("/{staffId:Guid}/reactivate",ReactivateStaff).RequireAuthorization("Admin_Role")
                .Produces(StatusCodes.Status204NoContent);
        }

        public static async Task<IResult>UploadStaffDocument(Guid staffId, IFormFile formFile, string fileName, IStaffService staffService, CancellationToken cancellationToken)
        {
            var result = await staffService.UploadStaffDocumentAsync(new StaffId(staffId), formFile,fileName,cancellationToken);
            return result.IsFailure ? result.ToProblem() : TypedResults.Ok(new UploadedFileResponse(result.Value));
        }

        public static async Task<IResult>UploadProfileImageForStaff(Guid staffId, IFormFile formFile, IStaffService staffService, CancellationToken cancellationToken)
        {
            var result = await staffService.UploadProfileImageForStaffAsync(new StaffId(staffId), formFile,cancellationToken);
            return result.IsFailure ? result.ToProblem() : TypedResults.Ok(new UploadedFileResponse(result.Value));
        }
        public static async Task<IResult>GetStaffDocument(Guid staffId, string key, IStaffService staffService, CancellationToken cancellationToken)
        {
            var result = await staffService.GetStaffDocumentsAsync(new StaffId(staffId), key, cancellationToken);
            return result.IsFailure ? result.ToProblem() : TypedResults.File(result.Value.Content, result.Value.ContentType,
                // A download, never shown inline, under the name it was uploaded with.
                fileDownloadName: VCare.SharedKernel.Domain.StorageKeys.DownloadName(key));
        }

        public static async Task<IResult>GetStaffProfileImage(Guid staffId, IStaffService staffService, HttpContext httpContext, CancellationToken cancellationToken)
        {
            var result = await staffService.GetProfileImageAsync(new StaffId(staffId), cancellationToken);
            if (result.IsFailure) return result.ToProblem();
            httpContext.Response.Headers.CacheControl = "private, max-age=300";
            return TypedResults.File(result.Value.Content, result.Value.ContentType);
        }

        public static async Task<IResult>ListStaffDocuments(Guid staffId, IStaffService staffService, CancellationToken cancellationToken)
        {
            var result = await staffService.ListDocumentsAsync(new StaffId(staffId), cancellationToken);
            return result.IsFailure ? result.ToProblem() : TypedResults.Ok(result.Value);
        }

        public static async Task<IResult>DeactivateStaff(Guid staffId, DeactivateStaffRequest request,
            IStaffService staffService, CancellationToken cancellationToken)
        {
            var response = await staffService.DeactivateStaffAsync(new StaffId(staffId), request, cancellationToken);
            return response.IsFailure ? response.ToProblem() : TypedResults.NoContent();
        }

        public static async Task<IResult>ReactivateStaff(Guid staffId, IStaffService staffService, CancellationToken cancellationToken)
        {
            var response = await staffService.ReactivateStaffAsync(new StaffId(staffId), cancellationToken);
            return response.IsFailure ? response.ToProblem() : TypedResults.NoContent();
        }

        public static async Task<IResult>CreateStaff(CreateStaffRequest request, 
            IStaffService staffService, CancellationToken cancellationToken)
        {
            var response = await staffService.CreateStaffAsync(request,cancellationToken);
            return response.IsFailure 
                ? response.ToProblem() 
                : TypedResults.Created($"/api/staff/{response.Value.Id}", response.Value);
        }

        public static async Task<IResult> ListStaff(IStaffService staffService, CancellationToken cancellationToken)
        {
            var list = await staffService.ListStaffAsync(cancellationToken);
            return TypedResults.Ok(list);
        }

        public static async Task<IResult>GetStaff(Guid staffId, 
            IStaffService staffService, CancellationToken cancellationToken)
        {
            var response = await staffService.GetStaffByIdAsync(new StaffId(staffId),cancellationToken);
            return response.IsFailure ? response.ToProblem() : TypedResults.Ok(response.Value);
        }

        public static async Task<IResult>UpdateStaff(Guid staffId, UpdateStaffRequest request, 
            IStaffService staffService, CancellationToken cancellationToken)
        {
            var response = await staffService.UpdateStaffAsync(new StaffId(staffId),request,cancellationToken);
            return response.IsFailure ? response.ToProblem() : TypedResults.NoContent();
        }
    }
}
