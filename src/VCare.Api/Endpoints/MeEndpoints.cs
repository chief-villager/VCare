using src.Modules.CareHomes.Application.Contract;
using Staffs.Application.Services.Interface;
using VCare.Api.Dtos;
using VCare.SharedKernel.Abstractions;
using VCare.SharedKernel.Results;

namespace VCare.Api.Endpoints
{
    public static class MeEndpoints
    {
        public static void AddMeEndpoints(this IEndpointRouteBuilder app)
        {
            // In the host because it reads two modules: the caller's staff record and their care home.
            var me = app.MapGroup("/api/me").WithTags("Me").RequireAuthorization();
            me.MapGet("/", GetMe).RequireAuthorization("Admin_Or_Carer")
                .Produces<MeResponse>(StatusCodes.Status200OK);
        }

        public static async Task<IResult> GetMe(
            IStaffService staffService,
            ICareHomeService careHomeService,
            ICurrentUser currentUser,
            CancellationToken cancellationToken)
        {
            var staff = await staffService.GetStaffByIdAsync(new StaffId(currentUser.UserId), cancellationToken);
            if (staff.IsFailure)
            {
                return staff.ToProblem();
            }
            var careHome = await careHomeService.GetCareHomeAsync(currentUser.CareHomeId, cancellationToken);
            if (careHome.IsFailure)
            {
                return careHome.ToProblem();
            }
            return TypedResults.Ok(new MeResponse(
                staff.Value.Id, staff.Value.FirstName, staff.Value.LastName, staff.Value.Role, careHome.Value));
        }
    }
}
