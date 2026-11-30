using Staffs.Domain.Errors;
using VCare.Api.Dtos;
using VCare.Api.Services;
using VCare.SharedKernel.Results;

namespace VCare.Api.Endpoints
{
    public static class CareHomeRegistrationEndpoints
    {
        public static void AddCareHomeRegistrationEndpoint(this IEndpointRouteBuilder app)
        {
            // Anonymous by necessity: this is how the first account of a care home
            // comes into existence, so there is nobody to authenticate as yet.
            // It lives in the host, not in CareHomes, because it drives two modules.
            var registration = app.MapGroup("/api/carehome").WithTags("CareHome").AllowAnonymous();
            // Creates an account and sends an email, so it shares that rate limit.
            registration.MapPost("/",RegisterCareHome).RequireRateLimiting(Staffs.Infrastructure.AuthRateLimits.SendsEmail)
                .Produces<RegisterCareHomeResponse>(StatusCodes.Status201Created);
        }

        public static async Task<IResult> RegisterCareHome(
            RegisterCareHomeRequest request,
            CareHomeRegistrationService registrationService,
            CancellationToken cancellationToken)
        {
            // The first admin can't be invited: nobody yet could invite them. Refused
            // here, before anything is written, because the home and its admin are
            // saved by two modules with no transaction between them.
            if (string.IsNullOrWhiteSpace(request.Admin.Password))
                return Result.Failure(StaffErrors.PasswordRequired).ToProblem();

            var response = await registrationService.RegisterAsync(request, cancellationToken);
            return response.IsFailure
                ? response.ToProblem()
                : TypedResults.Created($"/api/carehome/{response.Value.CareHomeId}", response.Value);
        }
    }
}
