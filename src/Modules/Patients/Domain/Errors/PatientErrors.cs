using VCare.SharedKernel.Results;

namespace VCare.Modules.Patients.Domain.Errors;

public static class PatientErrors
{
    public static Error NotFound(Guid id) =>
        Error.NotFound("Patients.NotFound", $"Patient with id '{id}' was not found.");

    // The query filter already hides other homes' residents; this is the backstop.
    public static readonly Error OtherCareHome =
        Error.Forbidden("Patients.OtherCareHome", "This resident belongs to another care home.");
}
