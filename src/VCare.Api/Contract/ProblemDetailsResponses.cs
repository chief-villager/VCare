using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace VCare.Api.Contract;

/// <summary>
/// Says in the OpenAPI document what an error looks like. A failed result leaves as
/// problem details with a Module.Reason <c>code</c> (ToProblem), and the framework's
/// own 400s and 500s are problem details too, so every operation gets a
/// <c>default</c> response pointing at one schema. Without it the generated client
/// can't type <c>error</c>.
/// </summary>
internal sealed class ProblemDetailsResponses : IOpenApiDocumentTransformer
{
    public const string SchemaName = "ProblemDetails";

    public Task TransformAsync(OpenApiDocument document, OpenApiDocumentTransformerContext context, CancellationToken cancellationToken)
    {
        document.Components ??= new OpenApiComponents();
        document.Components.Schemas ??= new Dictionary<string, IOpenApiSchema>();
        document.Components.Schemas[SchemaName] = new OpenApiSchema
        {
            Type = JsonSchemaType.Object,
            Properties = new Dictionary<string, IOpenApiSchema>
            {
                ["type"] = new OpenApiSchema { Type = JsonSchemaType.String },
                ["title"] = new OpenApiSchema { Type = JsonSchemaType.String },
                ["status"] = new OpenApiSchema { Type = JsonSchemaType.Integer, Format = "int32" },
                ["detail"] = new OpenApiSchema { Type = JsonSchemaType.String },
                ["instance"] = new OpenApiSchema { Type = JsonSchemaType.String },
                ["code"] = new OpenApiSchema
                {
                    Type = JsonSchemaType.String,
                    Description = "Why it failed, as Module.Reason (for example Medications.ResidentLeftHome). " +
                        "Missing from errors the API didn't anticipate, such as a 500 or a request it couldn't read.",
                },
            },
        };

        foreach (var operation in document.Paths.Values.SelectMany(path => path.Operations?.Values ?? Enumerable.Empty<OpenApiOperation>()))
        {
            operation.Responses ??= new OpenApiResponses();
            operation.Responses["default"] = new OpenApiResponse
            {
                Description = "Problem details; code says why",
                Content = new Dictionary<string, OpenApiMediaType>
                {
                    ["application/problem+json"] = new() { Schema = new OpenApiSchemaReference(SchemaName, document) },
                },
            };
        }

        return Task.CompletedTask;
    }
}
