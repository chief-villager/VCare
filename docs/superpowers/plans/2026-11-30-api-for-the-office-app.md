# API for the office app: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the eight API gaps the office app runs into, so phase 2 can build it against a
stable, typed contract.

**Architecture:** Each change is placed the way VCare already works:

- Endpoint groups stay in the module that owns the data.
- Anything that spans modules lives in the host (`VCare.Api`).
- Every behaviour is proven by an integration test that goes through the real API and SQL Server
  (`tests/VCare.IntegrationTests`).
- The committed OpenAPI document becomes the contract, and a test fails whenever the API drifts from
  it.

**Tech stack:** .NET 10, ASP.NET Core minimal APIs, EF Core 10 on SQL Server, ASP.NET Identity, xUnit
and Testcontainers.

**Spec:** `docs/superpowers/specs/2026-11-29-vcare-front-ends-design.md`, section 8, phase 1. The
rows of that table follow this plan's task numbers.

## Global constraints

- Warnings are errors, nullable is on, and the language is C# 14 (`Directory.Build.props`). New code
  compiles clean.
- Follow the module's existing shape:
  - services return `Result` or `Result<T>`;
  - endpoints turn failures into problem details with `ToProblem()`;
  - errors are made with `Error.Validation / NotFound / Conflict / Unauthorized`, with a `Module.Reason` code.
- The authorization policies are `Admin_Role`, `Carer_Role` and `Admin_Or_Carer`. A new route always
  names one of them.
- A care home's data is limited to the caller's home: by row-level security, and by an explicit
  `currentUser.CareHomeId` filter wherever the module already filters that way.
- Medication and resident times are the care home's wall-clock time and get no `Z`. Visit check-in
  and check-out, audit entries and care plan version times are UTC and carry `Z`.
- Enums go on the wire as names. Requests still accept numbers, which is the converter's default.
- The web refresh cookie is `vcare_refresh`, with `HttpOnly; Secure; SameSite=Strict; Path=/api/auth`.
  It is used only when the request has the header `X-VCare-Client: web`.
- The new settings are `Hosting:VerifyEmailPageUrl` and `Hosting:AcceptInvitePageUrl`. Both are
  optional: without the first, verification links keep pointing at the API; without the second,
  staff can't be invited.
- Every task ends by regenerating the contract (Task 1) and updating the README and Postman for what
  it changed.
- The integration tests need Docker. Run them with
  `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~<Class>"`.
- Commits made by an agent end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review focus

These five inputs are the likeliest to bite someone using this API, and no feature test would
otherwise exercise them. Each has its own test, in the task that owns the code:

1. **A UTC time read back on a server whose clock isn't UTC.** CI runs in UTC, so a value that's
   only correct by luck still passes there. The test checks the value against the real UTC now
   within a minute, not just the `Z` (Task 5).
2. **The audit trail paged with a `before` written with an offset**, such as `…+01:00`, the way a
   browser in the UK formats it in summer. It must page from the same instant (Task 5).
3. **A web request with the web header and a refresh token in the body but no cookie.** It must be
   refused. A token copied into a body must not count as a web session (Task 6).
4. **An invitation accepted after the staff member was deactivated.** It must be refused, and they
   still can't sign in (Task 7).
5. **A deactivated member of staff on the staff list.** They stay on it, marked inactive, so old MAR
   entries still show a name. Their contact details are left out (Task 2).

---

### Task 1: The committed OpenAPI document is the contract

**Files:**
- Create: `tests/VCare.Api.Tests/OpenApiContractTests.cs`
- Modify: `postman/specs/VCare.Api | v1/index.json` (regenerated)
- Modify: `README.md` (a line under "API overview" on how to regenerate the spec)

**Interfaces:**
- Consumes: `ApiFactory` in `tests/VCare.Api.Tests/EndpointAntiforgeryTests.cs`, which serves
  `/openapi/v1.json` in Development with no database.
- Produces: the regeneration command every later task runs:
  `VCARE_UPDATE_OPENAPI=1 dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests`.

- [ ] **Step 1: Write the test**

```csharp
public class OpenApiContractTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task The_committed_openapi_document_matches_what_the_api_serves()
    {
        var served = JsonNode.Parse(await factory.CreateClient().GetStringAsync("/openapi/v1.json"))!.AsObject();
        var path = Path.Combine(RepoRoot(), "postman", "specs", "VCare.Api | v1", "index.json");
        var committed = JsonNode.Parse(await File.ReadAllTextAsync(path))!.AsObject();

        // The servers list differs per host; the committed one is Postman's.
        served.Remove("servers");
        var servers = committed["servers"]?.DeepClone();
        committed.Remove("servers");

        if (Environment.GetEnvironmentVariable("VCARE_UPDATE_OPENAPI") == "1")
        {
            await File.WriteAllTextAsync(path, WithServers(served, servers));
            return;
        }
        Assert.True(JsonNode.DeepEquals(committed, served),
            "The API's OpenAPI document has changed. Regenerate it: " +
            "VCARE_UPDATE_OPENAPI=1 dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests");
    }
}
```

- `RepoRoot()` walks up from `AppContext.BaseDirectory` until it finds `VCare.slnx`.
- `WithServers(served, servers)` writes the document indented by two spaces, with `servers` back in
  its place after `info`.

- [ ] **Step 2: Watch it fail**

Change `info.title` in the committed file to `"Drift"`, then run
`dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests`.
Expected: FAIL, with the "Regenerate it" message. Put the title back afterwards.

- [ ] **Step 3: Regenerate and pass**

Run `VCARE_UPDATE_OPENAPI=1 dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests`, then
`git diff -- "postman/specs"`. Expected: no diff, or only real drift since the spec was last updated
by hand. Then run `dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests`.
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add tests/VCare.Api.Tests/OpenApiContractTests.cs "postman/specs/VCare.Api | v1/index.json" README.md
git commit -m "Fail the build when the OpenAPI document drifts from the committed spec" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The staff list, and a carer for tests

**Files:**
- Modify: `tests/VCare.IntegrationTests/TestHome.cs`
- Create: `tests/VCare.IntegrationTests/StaffListTests.cs`
- Modify: `src/Modules/Staffs/Application/Dto/CreateStaffRequest.cs`
- Modify: `src/Modules/Staffs/Application/Abstraction/IStaffRepository.cs`, `src/Modules/Staffs/Infrastructure/Repositories/StaffRepository.cs`
- Modify: `src/Modules/Staffs/Application/Services/Interface/IStaffService.cs`, `src/Modules/Staffs/Application/Services/StaffService.cs`
- Modify: `src/Modules/Staffs/Presentation/StaffEndpoints.cs`
- Create: `postman/collections/VCare.Api - v1/api/staff/-api-staff-list.request.yaml`
- Modify: `README.md` (the Staff row)

**Interfaces:**
- Produces, for later tasks' tests:
  - `public sealed record TestHome(Guid CareHomeId, Guid AdminStaffId, HttpClient Admin, SqlServerFixture Sql)`
  - `public Task<TestCarer> AddCarerAsync(string firstName)` on `TestHome`
  - `public sealed record TestCarer(Guid StaffId, string UserName, HttpClient Client)`
- Produces, for the apps:
  - `public record StaffListItem(Guid Id, string FirstName, string LastName, string Role, bool IsActive)`
  - `GET /api/staff`, under `Admin_Or_Carer`, returns `StaffListItem[]` ordered by last name, then first name.

- [ ] **Step 1: Add the carer helper to `TestHome`**

`AddCarerAsync(firstName)`:

1. POSTs `/api/staff` as the admin with role `"Carer"`, `password = TestHome.Password`, and a
   username and email unique to the call: `{first}.{8 hex chars}` and `{first}.{hex}@carers.test`.
2. Confirms the email with the same `UPDATE Auth.AspNetUsers SET EmailConfirmed = 1` that
   `TestHomes` uses.
3. Signs in, and returns a client with the bearer token set.

`TestHomes.RegisterAsync` passes `sql` as the new fourth argument.

- [ ] **Step 2: Write the failing tests** in `StaffListTests.cs`, in `[Collection(SqlServerCollection.Name)]`

```csharp
[Fact]
public async Task The_list_has_every_member_of_the_home_with_their_role_and_whether_they_are_active()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var tola = await home.AddCarerAsync("Tola");
    var remi = await home.AddCarerAsync("Remi");
    Assert.Equal(HttpStatusCode.NoContent, (await home.Admin.PostAsJsonAsync(
        $"/api/staff/{remi.StaffId}/deactivate", new { reason = "Left the home" })).StatusCode);

    var list = (await home.Admin.GetFromJsonAsync<JsonElement>("/api/staff")).EnumerateArray().ToList();

    var admin = Assert.Single(list, s => s.GetProperty("id").GetGuid() == home.AdminStaffId);
    Assert.Equal("admin", admin.GetProperty("role").GetString(), ignoreCase: true);
    Assert.True(Assert.Single(list, s => s.GetProperty("id").GetGuid() == tola.StaffId).GetProperty("isActive").GetBoolean());
    // Still listed, so their name stays on what they recorded.
    Assert.False(Assert.Single(list, s => s.GetProperty("id").GetGuid() == remi.StaffId).GetProperty("isActive").GetBoolean());
}

[Fact]
public async Task The_list_leaves_out_contact_details()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var item = (await home.Admin.GetFromJsonAsync<JsonElement>("/api/staff")).EnumerateArray().First();
    Assert.False(item.TryGetProperty("email", out _));
    Assert.False(item.TryGetProperty("phoneNumber", out _));
    Assert.False(item.TryGetProperty("address", out _));
}

[Fact]
public async Task A_carer_can_read_the_list() // the witness picker and the MAR's staff key need it
{
    var home = await sql.Homes.GetAsync("Oak House");
    var carer = await home.AddCarerAsync("Yemi");
    var list = (await carer.Client.GetFromJsonAsync<JsonElement>("/api/staff")).EnumerateArray();
    Assert.Contains(list, s => s.GetProperty("id").GetGuid() == carer.StaffId);
}

[Fact]
public async Task Another_home_sees_none_of_them()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var elsewhere = await sql.Homes.GetAsync("Elm House");
    var list = (await elsewhere.Admin.GetFromJsonAsync<JsonElement>("/api/staff")).EnumerateArray();
    Assert.DoesNotContain(list, s => s.GetProperty("id").GetGuid() == home.AdminStaffId);
}
```

- [ ] **Step 3: Run them and watch them fail**

Run: `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~StaffListTests"`
Expected: FAIL, because `GET /api/staff` returns 405 or 404.

- [ ] **Step 4: Implement**

- `Task<IReadOnlyList<Staff>> ListAsync(CareHomeId careHomeId, CancellationToken cancellationToken = default)`
  on `IStaffRepository` and `StaffRepository`: `AsNoTracking`, filtered to the home, ordered by
  `LastName` then `FirstName`.
- `Task<IReadOnlyList<StaffListItem>> ListStaffAsync(CancellationToken cancellationToken)` on
  `IStaffService` and `StaffService`, using `currentUser.CareHomeId`. `IsActive` is
  `DeactivatedAt is null`, as `StaffResponse` already works it out.
- `staff.MapGet("/", ListStaff).RequireAuthorization("Admin_Or_Carer")`, with the handler
  `public static async Task<IResult> ListStaff(IStaffService staffService, CancellationToken cancellationToken)`
  returning `TypedResults.Ok(list)`.

- [ ] **Step 5: Run them and watch them pass**

Run: `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~StaffListTests"`
Expected: PASS, 4 tests.

- [ ] **Step 6: Regenerate the contract, update the README and Postman, and run the whole suite**

1. Run `VCARE_UPDATE_OPENAPI=1 dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests`.
2. Add `GET /api/staff` to the README's Staff row.
3. Add the Postman request: `$kind: http-request`, `GET {{baseUrl}}/api/staff`, `order: 1500`.
4. Run `dotnet test`. Expected: every test passes.

- [ ] **Step 7: Commit**

```bash
git add -A tests/VCare.IntegrationTests src/Modules/Staffs postman README.md
git commit -m "List a care home's staff for the office and carer apps" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Who am I, and my care home

**Files:**
- Create: `src/Modules/CareHomes/Application/Contract/Dto/CareHomeResponse.cs`
- Modify: `src/Modules/CareHomes/Application/Contract/ICareHomeService.cs`, `src/Modules/CareHomes/Application/Service/CareHomeService.cs`
- Modify: `src/Modules/CareHomes/Presentation/CareHomeEndpoints.cs`
- Create: `src/VCare.Api/Dtos/MeResponse.cs`, `src/VCare.Api/Endpoints/MeEndpoints.cs`
- Modify: `src/VCare.Api/Program.cs`
- Create: `tests/VCare.IntegrationTests/MeTests.cs`
- Create: `postman/collections/VCare.Api - v1/api/me/-api-me.request.yaml`; add a `GET` to `postman/collections/VCare.Api - v1/api/carehome/me/`
- Modify: `README.md` (new "Me" row; the Care home row gains `GET`)

**Interfaces:**
- Consumes: `IStaffService.GetStaffByIdAsync(StaffId, CancellationToken)`, which returns `StaffResponse`, and `ICurrentUser`.
- Produces:
  - `public sealed record CareHomeResponse(Guid Id, string Name, string Address, string Email, string TimeZoneId)`
  - `Task<Result<CareHomeResponse>> GetCareHomeAsync(Guid careHomeId, CancellationToken cancellationToken)`
    on `ICareHomeService`. When the home is missing it returns `Error.NotFound("CareHomes.NotFound", "This care home was not found.")`.
  - `GET /api/carehome/me`, under `Admin_Or_Carer`, returns `CareHomeResponse`.
  - `public sealed record MeResponse(Guid StaffId, string FirstName, string LastName, string Role, CareHomeResponse CareHome)`
  - `GET /api/me`, under `Admin_Or_Carer` and tagged `Me`, returns `MeResponse`. It's mapped by
    `public static void AddMeEndpoints(this IEndpointRouteBuilder app)`.

- [ ] **Step 1: Write the failing tests**

```csharp
[Fact]
public async Task An_admin_sees_who_they_are_and_their_homes_clock()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var me = await home.Admin.GetFromJsonAsync<JsonElement>("/api/me");
    Assert.Equal(home.AdminStaffId, me.GetProperty("staffId").GetGuid());
    Assert.Equal("Ada", me.GetProperty("firstName").GetString());
    Assert.Equal("admin", me.GetProperty("role").GetString(), ignoreCase: true);
    Assert.Equal("Oak House", me.GetProperty("careHome").GetProperty("name").GetString());
    Assert.Equal("Europe/London", me.GetProperty("careHome").GetProperty("timeZoneId").GetString());
}

[Fact]
public async Task A_carer_sees_their_own_role()
{
    var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Ngozi");
    var me = await carer.Client.GetFromJsonAsync<JsonElement>("/api/me");
    Assert.Equal(carer.StaffId, me.GetProperty("staffId").GetGuid());
    Assert.Equal("carer", me.GetProperty("role").GetString(), ignoreCase: true);
}

[Fact]
public async Task Without_a_token_it_is_refused()
{
    using var anonymous = sql.Api.CreateClient();
    Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/me")).StatusCode);
}

[Fact]
public async Task Any_member_of_staff_can_read_their_homes_details()
{
    var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Ife");
    var home = await carer.Client.GetFromJsonAsync<JsonElement>("/api/carehome/me");
    Assert.Equal("Europe/London", home.GetProperty("timeZoneId").GetString());
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~MeTests"`
Expected: FAIL, with 404 on `/api/me` and 405 on `GET /api/carehome/me`.

- [ ] **Step 3: Implement**

- `GetCareHomeAsync` reads through `ICareHomeRepository.GetByIdAsync(new CareHomeId(id))`.
- `carehome.MapGet("/me", GetCareHome).RequireAuthorization("Admin_Or_Carer")` takes the id from
  `ICurrentUser`.
- `MeEndpoints` gets the caller's staff record and home and returns a failure's `ToProblem()`
  unchanged.
- In `Program.cs`, add `app.AddMeEndpoints();` next to the other `Add…Endpoints` calls.

- [ ] **Step 4: Run them and watch them pass**

Run: `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~MeTests"`
Expected: PASS, 4 tests.

- [ ] **Step 5: Regenerate the contract, update the README and Postman, and run `dotnet test`**

Expected: every test passes.

- [ ] **Step 6: Commit**

```bash
git add -A src/Modules/CareHomes src/VCare.Api tests/VCare.IntegrationTests postman README.md
git commit -m "Tell a signed-in client who they are and their home's time zone" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Enums go on the wire as names

**Files:**
- Modify: `src/VCare.Api/Program.cs`
- Modify: `src/Modules/Medications/Application/Services/Dtos.cs` (`ScheduleResponse.DaysOfWeek` becomes a string)
- Modify: `src/Modules/Medications/Application/Services/MedicationService.cs` (around line 410, where `ScheduleResponse` is built)
- Modify: `tests/VCare.IntegrationTests/ResidentRecordTests.cs` (lines 35, 41, 56 and 76 read `residency` as a number)
- Create: `tests/VCare.IntegrationTests/WireFormatTests.cs`
- Modify: `README.md` (one line in "API overview")

**Interfaces:**
- Produces: every enum in a response is its name, for example `"residency": "Current"` and
  `"allergyStatus": "Unknown"`. `ScheduleResponse.DaysOfWeek` is a `string` in the form the request
  takes, for example `"Mon, Thu"`, and is `"None"` when no days are set.

- [ ] **Step 1: Write the failing tests** in `WireFormatTests.cs`

```csharp
[Fact]
public async Task Enums_are_sent_by_name()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var resident = await home.RegisterResidentAsync("Hannah");
    var summary = await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}");
    Assert.Equal("Unknown", summary.GetProperty("allergyStatus").GetString());
    Assert.Equal("Current", summary.GetProperty("residency").GetString());
}

[Fact]
public async Task A_weekly_schedules_days_come_back_in_the_form_they_were_sent()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var resident = await home.RegisterResidentAsync("Wura");
    Assert.True((await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/allergies/none", new { })).IsSuccessStatusCode);
    var created = await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/medication", new
    {
        medicatioName = "Alendronic acid 70 mg tablets", medicationRoute = "ORAL", instructions = "Before breakfast",
        startDate = "2026-11-02", endDate = (string?)null, prescriber = "Dr Okafor", isPrn = false,
        prnIndication = (string?)null, prnMinIntervalMinutes = (int?)null, prnMaxDose24h = (string?)null,
        isControlledDrug = false, status = "Active",
        schedules = new[] { new { dose = "1 tablet", fType = "SpecificWeekdays", times = new[] { "07:00:00" },
            intervalDays = 0, daysOfWeek = "Mon, Thu", anchorDate = (string?)null,
            effectiveFrom = "2026-11-02", effectiveTo = (string?)null, sequence = 1 } },
    });
    var orderId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("orderId").GetGuid();

    var order = await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/medication/{orderId}");

    Assert.Equal("Mon, Thu", order.GetProperty("schedules")[0].GetProperty("daysOfWeek").GetString());
    Assert.Equal("SpecificWeekdays", order.GetProperty("schedules")[0].GetProperty("fType").GetString());
    Assert.Equal("ORAL", order.GetProperty("route").GetString());
}
```

The order's create response returns `201` or `200` today. Assert `created.IsSuccessStatusCode`
before reading it, so a wrong body fails with a clear message.

- [ ] **Step 2: Run them and watch them fail**

Run: `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~WireFormatTests"`
Expected: FAIL, because the value is a number, not a string.

- [ ] **Step 3: Implement**

- In `Program.cs`, add
  `builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));`.
- Change `ScheduleResponse(…, DayOfWeekFlags DaysOfWeek, …)` to `string DaysOfWeek`, filled from
  `s.DaysOfWeek.ToString()`.
- Change the four `residency` assertions in `ResidentRecordTests` to `"Current"` and `"Discharged"`.

- [ ] **Step 4: Run them and watch them pass, then run `dotnet test`**

Expected: every test passes. The OpenAPI document now lists enum names (Step 5 regenerates it).

- [ ] **Step 5: Regenerate the contract and add the README line "Enums are sent by name; requests accept names."**

- [ ] **Step 6: Commit**

```bash
git add -A src tests "postman/specs" README.md
git commit -m "Send enums by name so clients can read them" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: UTC times say they are UTC

**Files:**
- Create: `src/VCare.SharedKernel/Persistence/UtcDateTime.cs`
- Modify: `src/Modules/Visitation/Infrastructure/Persistence/Configurations/VisitConfiguration.cs` (`VisitRecord.CheckedInAt`, `CheckedOutAt`)
- Modify: `src/VCare.SharedKernel/Auditing/AuditModel.cs` (`AuditEntry.OccurredAt`)
- Modify: `src/Modules/CarePlans/Infrastructure/Persistence/Configurations/CarePlanConfiguration.cs` (`CarePlanVersion.EditedAt`)
- Modify: `src/Modules/Audit/AuditModule.cs:67` (`before` becomes `DateTimeOffset?`)
- Modify: `tests/VCare.IntegrationTests/WireFormatTests.cs`
- Modify: `README.md` (a "Times" paragraph in "API overview")

**Interfaces:**
- Produces:
  - `public static class UtcDateTime` with
    `public static readonly ValueConverter<DateTime, DateTime> Converter` and
    `public static readonly ValueConverter<DateTime?, DateTime?> NullableConverter`.
    Reading marks the value `DateTimeKind.Utc`. Writing stores it unchanged: every writer already
    stamps from `GetUtcNow()`, and calling `ToUniversalTime()` on an unspecified value would shift it.
  - `GET /api/patient/{id}/audit?before=` accepts any ISO 8601 instant, with `Z` or an offset.

- [ ] **Step 1: Write the failing tests** (add them to `WireFormatTests`)

```csharp
[Fact]
public async Task A_check_in_time_is_sent_as_utc()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var carer = await home.AddCarerAsync("Bisi");
    var resident = await home.RegisterResidentAsync("Clara");
    // The visit is now on the home's own clock, so the test doesn't depend on when it runs.
    var london = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, "Europe/London");
    Assert.True((await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/visit", new
    {
        visitDays = new[] { london.ToString("yyyy-MM-dd") }, visitTime = london.ToString("HH:mm:00"),
    })).IsSuccessStatusCode);
    var visitId = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/visit"))[0].GetProperty("id").GetGuid();
    Assert.True((await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/visit/{visitId}/assign", new { staffId = carer.StaffId })).IsSuccessStatusCode);
    Assert.True((await carer.Client.PostAsync($"/api/patient/{resident}/visit/{visitId}/check-in", null)).IsSuccessStatusCode);

    var visit = await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/visit/{visitId}");
    var sent = visit.GetProperty("records")[0].GetProperty("checkedInAt").GetString()!;

    Assert.EndsWith("Z", sent);
    // Right in absolute terms, not just labelled: CI runs in UTC and would hide a shifted value.
    Assert.InRange(DateTimeOffset.Parse(sent), DateTimeOffset.UtcNow.AddMinutes(-1), DateTimeOffset.UtcNow.AddMinutes(1));
}

[Fact]
public async Task Audit_and_care_plan_version_times_are_sent_as_utc()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var resident = await home.RegisterResidentAsync("Doris");
    Assert.Equal(HttpStatusCode.Created, (await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/careplan",
        new { goal = "Eat well", diagnoses = new[] { new { name = "Low appetite", goalDescription = "Keep weight steady", intervention = "Offer snacks between meals" } } })).StatusCode);

    var entry = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/audit"))[0];
    var version = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/careplan/versions"))[0];

    Assert.EndsWith("Z", entry.GetProperty("occurredAt").GetString());
    Assert.EndsWith("Z", version.GetProperty("editedAt").GetString());
}

[Fact]
public async Task The_trail_pages_from_the_same_instant_whatever_offset_before_is_written_in()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var resident = await home.RegisterResidentAsync("Grace");
    Assert.Equal(HttpStatusCode.OK, (await home.Admin.PostAsJsonAsync($"/api/patient/{resident}/allergies",
        new { substance = "Latex", reaction = "Hives", severity = "Moderate" })).StatusCode);
    var trail = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/audit")).EnumerateArray().ToList();
    var newest = DateTimeOffset.Parse(trail[0].GetProperty("occurredAt").GetString()!);

    var summer = Uri.EscapeDataString(newest.ToOffset(TimeSpan.FromHours(1)).ToString("O"));
    var older = (await home.Admin.GetFromJsonAsync<JsonElement>($"/api/patient/{resident}/audit?before={summer}")).EnumerateArray().ToList();

    Assert.All(older, e => Assert.True(DateTimeOffset.Parse(e.GetProperty("occurredAt").GetString()!) < newest));
    Assert.Equal(trail.Count(e => DateTimeOffset.Parse(e.GetProperty("occurredAt").GetString()!) < newest), older.Count);
}
```

- [ ] **Step 2: Run them and watch them fail**

Run: `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~WireFormatTests"`
Expected: FAIL, because the times have no `Z`.

- [ ] **Step 3: Implement**

- Apply `UtcDateTime.Converter` or `UtcDateTime.NullableConverter` with
  `.HasConversion(...)` on the four properties.
- In `GetResidentTrail`, change the parameter to `DateTimeOffset? before` and pass
  `before?.UtcDateTime` to `ForResidentAsync`.

- [ ] **Step 4: Run them and watch them pass, then check nothing needs a migration**

1. Run `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~WireFormatTests|FullyQualifiedName~AuditTrailTests"`.
   Expected: PASS, including the existing `Paging_through_a_trail_returns_every_entry_of_a_save_once`.
2. Run `scripts/migrations.sh check`. Expected: every module reports no pending model changes,
   because a converter between the same types doesn't change the schema.

- [ ] **Step 5: Regenerate the contract, add the README "Times" paragraph, and run `dotnet test`**

The paragraph says that dose, absence, weight and leaving times are the care home's wall-clock time
with no offset, and that check-in, check-out, audit and care plan version times are UTC and end in
`Z`.

- [ ] **Step 6: Commit**

```bash
git add -A src tests "postman/specs" README.md
git commit -m "Mark UTC times with Z so clients can tell them from the home's clock" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The web keeps its refresh token in a cookie

**Files:**
- Create: `src/Modules/Staffs/Presentation/WebSessionCookie.cs`
- Modify: `src/Modules/Staffs/Presentation/AuthEndpoints.cs` (`Login`, `Refresh`, `Logout`)
- Modify: `src/Modules/Staffs/Application/Dto/AuthRequests.cs` (`LoginResponse.RefreshToken` becomes `string?`)
- Create: `tests/VCare.IntegrationTests/WebSessionTests.cs`
- Modify: `README.md` (the Auth row, and a note on the web header)

**Interfaces:**
- Produces:
  - `public static class WebSessionCookie`, with `const string ClientHeader = "X-VCare-Client"`,
    `const string ClientHeaderValue = "web"` and `const string CookieName = "vcare_refresh"`.
  - `static bool IsWebClient(HttpRequest request)`
  - `static void Write(HttpResponse response, string refreshToken, TimeSpan lifetime)`, with
    `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/auth`, `MaxAge = lifetime` and
    `IsEssential = true`.
  - `static string? Read(HttpRequest request)`
  - `static void Clear(HttpResponse response)`
  - `public record LoginResponse(string AccessToken, string? RefreshToken)`. `RefreshToken` is null
    for web clients.
  - `Refresh` and `Logout` take `RefreshRequest? request` and `LogoutRequest? request`, so a web
    client can send an empty body.
  - With no usable token, refresh returns 401 with code `Auth.NoRefreshToken`.
  - The cookie lasts `JwtSettings.MaxSessionHours` (`IOptions<JwtSettings>`), and the server still
    enforces the real expiry.

- [ ] **Step 1: Write the failing tests**

Every web client is
`sql.Api.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), HandleCookies = true })`,
with `DefaultRequestHeaders.Add("X-VCare-Client", "web")`. Secure cookies need `https`. Credentials
come from `home.AddCarerAsync(...)`, which gives `UserName` and `TestHome.Password`.

```csharp
[Fact]
public async Task Signing_in_from_the_web_puts_the_refresh_token_in_a_cookie_only_the_server_can_read()
{
    var carer = await (await sql.Homes.GetAsync("Oak House")).AddCarerAsync("Web");
    using var web = WebClient();
    var login = await web.PostAsJsonAsync("/api/auth/login", new { userName = carer.UserName, password = TestHome.Password });

    Assert.Equal(HttpStatusCode.OK, login.StatusCode);
    var body = await login.Content.ReadFromJsonAsync<JsonElement>();
    Assert.False(string.IsNullOrEmpty(body.GetProperty("accessToken").GetString()));
    Assert.Equal(JsonValueKind.Null, body.GetProperty("refreshToken").ValueKind);
    var cookie = Assert.Single(login.Headers.GetValues("Set-Cookie")).ToLowerInvariant();
    Assert.Contains("vcare_refresh=", cookie);
    Assert.Contains("httponly", cookie);
    Assert.Contains("secure", cookie);
    Assert.Contains("samesite=strict", cookie);
    Assert.Contains("path=/api/auth", cookie);
}

[Fact]
public async Task The_web_refreshes_with_its_cookie_and_gets_a_new_one()
// login, then POST /api/auth/refresh with no body: 200 with an access token, and a Set-Cookie
// whose vcare_refresh value differs from the login's.

[Fact]
public async Task Without_the_web_header_the_cookie_is_ignored()
// login on the web client, then refresh from a request with the same cookie but no header and body {}:
// 401 with code "Auth.NoRefreshToken".

[Fact]
public async Task With_the_web_header_a_token_in_the_body_is_ignored()
// app login (no header) gives a body refresh token; a web refresh with that token in the body and
// no cookie: 401 "Auth.NoRefreshToken".

[Fact]
public async Task Signing_out_on_the_web_ends_the_session_and_clears_the_cookie()
// login, keep the cookie value, logout: 204 and a Set-Cookie that expires vcare_refresh; then a web
// refresh sending the old value in a Cookie header: 401.

[Fact]
public async Task Apps_still_get_the_refresh_token_in_the_body()
// login without the header: refreshToken is a non-empty string and there is no Set-Cookie header.
```

Write each of the last five as fully as the first, with the assertions in its comment.

- [ ] **Step 2: Run them and watch them fail**

Run: `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~WebSessionTests"`
Expected: 5 FAIL. `Apps_still_get_the_refresh_token_in_the_body` already passes; it guards today's
behaviour.

- [ ] **Step 3: Implement** `WebSessionCookie` and the three handlers

When `IsWebClient`:

- `Login` and `Refresh` write the cookie and return `RefreshToken = null`.
- `Refresh` reads only the cookie.
- `Logout` reads only the cookie, revokes it if there is one, always clears it, and returns 204.

Without the header, behaviour is unchanged.

- [ ] **Step 4: Run them and watch them pass, then run `dotnet test`**

Expected: every test passes.

- [ ] **Step 5: Regenerate the contract and update the README Auth row**

The README says the office app sends `X-VCare-Client: web` and its refresh token lives in an
`HttpOnly` cookie.

- [ ] **Step 6: Commit**

```bash
git add -A src/Modules/Staffs tests/VCare.IntegrationTests "postman/specs" README.md
git commit -m "Keep the web's refresh token in an HttpOnly cookie" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Staff are invited, and email links open the app

**Files:**
- Modify: `src/VCare.SharedKernel/Domain/Hosting.cs` (`string? VerifyEmailPageUrl`, `string? AcceptInvitePageUrl`)
- Modify: `src/VCare.SharedKernel/Abstractions/INotification.cs`, `src/Modules/Notifications/Application/NotificationService.cs`
- Modify: `src/Modules/Staffs/Application/Services/Interface/IAuthService.cs`, `src/Modules/Staffs/Application/Services/AuthService.cs`
- Modify: `src/Modules/Staffs/Application/Services/Interface/IStaffService.cs`, `src/Modules/Staffs/Application/Services/StaffService.cs`
- Modify: `src/Modules/Staffs/Application/Dto/CreateStaffRequest.cs` (`Password` becomes `string?`), `src/Modules/Staffs/Application/Dto/AuthRequests.cs`
- Modify: `src/Modules/Staffs/Presentation/AuthEndpoints.cs`
- Modify: `src/VCare.Api/Endpoints/CareHomeRegistrationEndpoints.cs` (refuses a missing admin password before creating anything)
- Modify: `tests/VCare.IntegrationTests/SqlServerFixture.cs` (captured emails, the two settings)
- Create: `tests/VCare.IntegrationTests/CapturedEmails.cs`, `tests/VCare.IntegrationTests/InvitationTests.cs`
- Modify: `postman/collections/VCare.Api - v1/api/staff/-api-staff.request.yaml` (no `password`); create `postman/collections/VCare.Api - v1/api/auth/accept-invite/-api-auth-accept-invite.request.yaml`
- Modify: `README.md` (the configuration table and the Staff and Auth rows)

**Interfaces:**
- Produces:
  - `Task<Result> SendInvitationAsync(string email, string firstName, string url, CancellationToken cancellationToken)`
    on `INotification`. The subject is "You're invited to VCare" and the link reads "Set my password".
  - `Task<Result<string>> GenerateInvitationLinkAsync(string email)` on `IAuthService`. It builds
    `{AcceptInvitePageUrl}?email=…&token=…` with an Identity password-reset token.
  - `Task<Result> AcceptInvitationAsync(string email, string token, string password)` on both
    `IAuthService` and `IStaffService`. It sets the password with the token and confirms the email.
    A bad, used or stale token returns `Error.Validation("Auth.InvalidInvitation", "This invitation link is invalid or has already been used.")`.
  - `public record AcceptInvitationRequest(string Email, string Token, string Password)`, and
    `POST /api/auth/accept-invite`, which is anonymous, uses the `AuthRateLimits.SignIn` limit, and
    returns 204.
  - `POST /api/staff` without a password invites. If `AcceptInvitePageUrl` isn't set, it returns
    `Error.Validation("Staffs.InvitationsNotConfigured", "Set Hosting:AcceptInvitePageUrl to invite staff.")`.
  - Registering a care home still needs the admin's password:
    `Error.Validation("Staffs.PasswordRequired", "The first admin chooses their password when the home registers.")`.
    The registration endpoint checks this before it creates the home. `CreateStaffForCareHomeAsync`
    keeps the same check as a backstop.
  - `GenerateEmailVerificationLinkAsync` uses `{VerifyEmailPageUrl}?email=…&token=…` when the
    setting is there, and the API link when it isn't.
  - Tests get `public sealed class CapturedEmails : INotification`, which records
    `CapturedEmail(string Kind, string To, string Url)`, where `Kind` is `"Verification"`,
    `"PasswordReset"` or `"Invitation"`. It has `IReadOnlyCollection<CapturedEmail> All` and
    `string LinkFor(string to, string kind)`, which returns the latest such link or fails the test. `VCareApi` exposes it as `Emails`, registered
    with `ConfigureTestServices` in place of the real `INotification`. `VCareApi` also sets
    `Hosting:VerifyEmailPageUrl = http://localhost/verify-email` and
    `Hosting:AcceptInvitePageUrl = http://localhost/accept-invite`.

- [ ] **Step 1: Add `CapturedEmails` and wire it into `VCareApi`, then run `dotnet test tests/VCare.IntegrationTests`**

Expected: everything still passes. Nothing read the real emails before.

- [ ] **Step 2: Write the failing tests**

```csharp
[Fact]
public async Task An_invited_member_of_staff_sets_their_own_password_and_can_sign_in()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var (email, userName) = Unique("ola");
    Assert.Equal(HttpStatusCode.Created, (await home.Admin.PostAsJsonAsync("/api/staff", new
    {
        firstName = "Ola", lastName = "New", email, phoneNumber = "07000000009", address = "2 High Street",
        role = "Carer", userName,
    })).StatusCode);

    var link = new Uri(sql.Api.Emails.LinkFor(email, "Invitation"));
    Assert.Equal("http://localhost/accept-invite", link.GetLeftPart(UriPartial.Path));
    var query = QueryHelpers.ParseQuery(link.Query);
    using var anonymous = sql.Api.CreateClient();
    Assert.Equal(HttpStatusCode.NoContent, (await anonymous.PostAsJsonAsync("/api/auth/accept-invite",
        new { email, token = query["token"].ToString(), password = "Chosen!Passw0rd" })).StatusCode);

    Assert.Equal(HttpStatusCode.OK, (await anonymous.PostAsJsonAsync("/api/auth/login",
        new { userName, password = "Chosen!Passw0rd" })).StatusCode);
    Assert.DoesNotContain(sql.Api.Emails.All, e => e.To == email && e.Kind == "Verification");
}

[Fact]
public async Task An_invitation_works_once()
// accept twice with the same token: the second is 400 with code "Auth.InvalidInvitation".

[Fact]
public async Task A_deactivated_member_of_staff_cannot_use_their_invitation()
// invite, deactivate them (POST /api/staff/{id}/deactivate), then accept: 400 "Auth.InvalidInvitation";
// login with the password they tried: not 200.

[Fact]
public async Task A_member_of_staff_given_a_password_verifies_their_email_through_the_app()
// POST /api/staff with a password: LinkFor(email, "Verification") starts with "http://localhost/verify-email?".

[Fact]
public async Task Registering_a_home_still_needs_the_admins_password()
// POST /api/carehome with no admin password: 400 with code "Staffs.PasswordRequired".
```

`Unique(prefix)` returns `$"{prefix}.{hex}@staff.test"` and `$"{prefix}.{hex}"`. Write each test as
fully as the first. The registration test spends one of the 10 registrations per 15 minutes that the
whole test run shares, from one client address.

- [ ] **Step 3: Run them and watch them fail**

Run: `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~InvitationTests"`
Expected: FAIL. Creating staff without a password is a 400 validation error today, and
`/api/auth/accept-invite` is 404.

- [ ] **Step 4: Implement**

- With no password, `CreateStaffAsync` creates the Identity user with a generated password that the
  person never sees: 32 characters from `RandomNumberGenerator`, with at least one upper-case letter,
  one lower-case letter, one digit and one symbol.
- It then sends the invitation instead of the verification link.
- `ValidateNewStaffAsync` validates with that generated password.
- `CreateStaffForCareHomeAsync`, the registration path, refuses a missing password with
  `Staffs.PasswordRequired`.
- `AcceptInvitationAsync` calls `UserManager.ResetPasswordAsync`, and on success sets
  `EmailConfirmed = true` through `UserManager.UpdateAsync`. Deactivation changes the security
  stamp, which is what invalidates the token. If the deactivation test fails, check that first.

- [ ] **Step 5: Run them and watch them pass, then run `dotnet test`**

Expected: every test passes.

- [ ] **Step 6: Regenerate the contract and update Postman and the README**

Add both settings to the configuration table. Explain that `POST /api/staff` without `password`
sends an invitation.

- [ ] **Step 7: Commit**

```bash
git add -A src tests postman README.md
git commit -m "Invite staff to set their own password, and send email links to the app" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Photos, away status and document lists

**Files:**
- Modify: `src/Modules/Patients/Application/Dtos/PatientResponse.cs` (`PatientListItem` gains `bool HasPhoto`, `AbsenceKind? Away`; `PatientResponse` gains `bool HasPhoto`, last)
- Modify: `src/Modules/Patients/Infrastructure/Repositories/PatientRepository.cs` (`ListAsync` adds `.Include(p => p.Absences.Where(a => a.EndedAt == null))`)
- Modify: `src/Modules/Patients/Application/Services/IPatientService.cs`, `PatientService.cs`; `src/Modules/Patients/Presenstation/PatientEndpoint.cs`
- Modify: `src/Modules/Staffs/Application/Dto/CreateStaffRequest.cs` (`StaffResponse` gains `bool HasPhoto`, last), `IStaffService.cs`, `StaffService.cs`, `StaffEndpoints.cs`
- Create: `src/VCare.SharedKernel/Domain/DocumentListItem.cs`
- Create: `tests/VCare.IntegrationTests/InMemoryDocuments.cs`, `tests/VCare.IntegrationTests/PhotoAndDocumentTests.cs`
- Modify: `tests/VCare.IntegrationTests/SqlServerFixture.cs` (registers `InMemoryDocuments`)
- Create: Postman requests for the four new `GET`s
- Modify: `README.md` (the Patients and Staff rows)

**Interfaces:**
- Produces:
  - `public sealed record DocumentListItem(string Key, string FileName)`
  - `GET /api/patient/{id}/profile-image`, under `Admin_Or_Carer`. It streams the image with
    `Cache-Control: private, max-age=300`. With no photo it returns
    `Error.NotFound("Patients.NoPhoto", "This resident has no photo.")`.
  - `GET /api/staff/{id}/profile-image`, under `Admin_Or_Carer`. With no photo it returns
    `Error.NotFound("Staffs.NoPhoto", "This member of staff has no photo.")`.
  - `GET /api/patient/{id}/documents` under `Admin_Or_Carer`, and `GET /api/staff/{id}/documents`
    under `Admin_Role`. Each returns `DocumentListItem[]` ordered by file name, since documents
    store no upload time.
  - `PatientListItem.Away` is the kind of the resident's open `Hospital` or `Leave` absence, and
    null otherwise.
  - `HasPhoto` is `ProfilePictureUrl is not null` on both residents and staff. That field holds the
    storage key.
  - Service methods:
    - `Task<Result<(Stream Content, string ContentType)>> GetProfileImageAsync(PatientId patientId, CancellationToken cancellationToken)`
    - `Task<Result<IReadOnlyList<DocumentListItem>>> ListDocumentsAsync(PatientId patientId, CancellationToken cancellationToken)`
    - the same two for `StaffId`.
  - Tests get `InMemoryDocuments : IDocumentService`, which keeps bytes by key. It builds keys as
    `DocumentService` does, `{careHomeId}/{folder}/{Guid:N}_{name}`, with `folder` set to
    `documents` or `profiles`. It applies `UploadPolicy.ContentTypeFor` with `UploadPolicy.Documents`
    or `UploadPolicy.ProfileImages`, so a type the real service refuses is refused here too.

- [ ] **Step 1: Register `InMemoryDocuments` in `VCareApi`, then run `dotnet test tests/VCare.IntegrationTests`**

Expected: everything still passes.

- [ ] **Step 2: Write the failing tests**

`Png` is a valid 1×1 PNG as a `byte[]` constant. `UploadAsync(client, url, bytes, fileName)` posts
multipart form data with the file under the name `formFile`. A document upload also sends
`fileName` in the query, as the endpoint binds it.

```csharp
[Fact]
public async Task A_residents_photo_is_on_the_list_and_can_be_fetched()
{
    var home = await sql.Homes.GetAsync("Oak House");
    var resident = await home.RegisterResidentAsync("Pat");
    Assert.Equal(HttpStatusCode.OK, (await UploadAsync(home.Admin, $"/api/patient/{resident}/profile-image", Png, "pat.png")).StatusCode);

    var listed = Assert.Single((await home.Admin.GetFromJsonAsync<JsonElement>("/api/patient")).EnumerateArray(),
        r => r.GetProperty("id").GetGuid() == resident);
    Assert.True(listed.GetProperty("hasPhoto").GetBoolean());

    var photo = await home.Admin.GetAsync($"/api/patient/{resident}/profile-image");
    Assert.Equal(HttpStatusCode.OK, photo.StatusCode);
    Assert.Equal("image/png", photo.Content.Headers.ContentType!.MediaType);
    Assert.Equal(Png, await photo.Content.ReadAsByteArrayAsync());
    Assert.Contains("private", photo.Headers.CacheControl!.ToString());
}

[Fact]
public async Task A_resident_without_a_photo_says_so()
// GET profile-image: 404 with code "Patients.NoPhoto"; on the list, hasPhoto is false.

[Fact]
public async Task Another_homes_resident_photo_is_not_found()
// upload as Oak House, GET as Elm House: 404.

[Fact]
public async Task A_resident_in_hospital_is_marked_away_on_the_list()
// POST /absences { kind = "Hospital" }: on the list, away == "Hospital";
// POST /absences/end { endedAt = null }: away is null.

[Fact]
public async Task A_residents_documents_are_listed_by_name()
// upload "consent.pdf" (bytes starting "%PDF-1.4"): GET /documents has one item with
// fileName "consent.pdf" and the key the upload returned.

[Fact]
public async Task A_staff_members_photo_can_be_fetched_by_a_carer_and_their_documents_listed_by_an_admin()
// upload a staff photo and a document as the admin; a carer's GET /api/staff/{id}/profile-image is 200;
// the admin's GET /api/staff/{id}/documents lists the document; the carer's is 403.
```

Write each test as fully as the first.

- [ ] **Step 3: Run them and watch them fail**

Run: `dotnet test tests/VCare.IntegrationTests --filter "FullyQualifiedName~PhotoAndDocumentTests"`
Expected: FAIL. The properties are missing and the routes are 404.

- [ ] **Step 4: Implement**

- Photos and documents are read through `IDocumentService.GetProfileImageAsync` and
  `GetObjectAsync`, with the bucket from the storage options the services already use for document
  downloads.
- Check ownership as the existing document download does: `currentUser.CareHomeId` must match.
- Set the `Cache-Control` header in the photo endpoints with
  `httpContext.Response.Headers.CacheControl = "private, max-age=300"` before returning
  `TypedResults.File`.

- [ ] **Step 5: Run them and watch them pass, then run `dotnet test`**

Expected: every test passes.

- [ ] **Step 6: Regenerate the contract and update Postman and the README**

- [ ] **Step 7: Commit**

```bash
git add -A src tests postman README.md
git commit -m "Serve photos, show who is away, and list documents" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Every route says what it returns

This task was added during the build. The task 3 review found that none of the API's 64 operations
declares a response body in the OpenAPI document. Every handler returns `Task<IResult>`, so the
document can't infer what comes back. The typed client the apps generate from the document (spec
5.4) would type every request and no response.

**Files:**
- Modify: `tests/VCare.Api.Tests/OpenApiContractTests.cs` (a second test)
- Modify: every endpoint file that maps routes:
  - `src/VCare.Api/Endpoints/*.cs`
  - `src/Modules/*/Presentation/*.cs`
  - `src/Modules/Patients/Presenstation/*.cs`
  - `src/Modules/Audit/AuditModule.cs`
- Modify: `postman/specs/VCare.Api | v1/index.json` (regenerated)

**Interfaces:**
- Consumes: the served document from Task 1's `OpenApiContractTests`.
- Produces: every `200` or `201` response in the document has `content`. JSON bodies have
  `content["application/json"].schema`. File downloads declare their media type. The only
  exceptions are operations that return a success with no body, and they're named in the test's
  allowlist with the reason.

- [ ] **Step 1: Write the failing test**

```csharp
[Fact]
public async Task Every_route_that_returns_a_body_says_what_it_returns()
{
    var served = JsonNode.Parse(await DevelopmentClient().GetStringAsync("/openapi/v1.json"))!.AsObject();
    var silent = new List<string>();
    foreach (var (path, item) in served["paths"]!.AsObject())
    foreach (var (method, operation) in item!.AsObject())
    foreach (var (status, response) in operation!["responses"]!.AsObject())
    {
        if (status is not ("200" or "201")) continue;
        var name = $"{method.ToUpperInvariant()} {path} {status}";
        if (NoBody.ContainsKey(name)) continue;
        if (response!["content"] is not JsonObject content || content.Count == 0) silent.Add(name);
        else if (content["application/json"] is JsonObject json && json["schema"] is null) silent.Add(name);
    }
    Assert.True(silent.Count == 0, "These say nothing about what they return:\n" + string.Join("\n", silent));
}
```

- `NoBody` is a `Dictionary<string, string>` mapping each operation that returns a success with no
  body to the reason. It starts with `PUT /api/carehome/me 200` ("returns Ok() with no body") and
  any others the red run shows that genuinely return no body.
- `DevelopmentClient()` is the Development-environment client the first test already builds.
  Extract it, don't copy it.

- [ ] **Step 2: Run it and watch it fail**

Run `dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests`.
Expected: FAIL, listing about 60 operations.

- [ ] **Step 3: Declare each route's response**

Add `.Produces<T>(StatusCodes.Status200OK)`, or `Status201Created` for creates, to each `Map…`
call, where `T` is the type the handler passes to `TypedResults.Ok` or `TypedResults.Created`. That
might be, for example, `IReadOnlyList<StaffListItem>` or `IEnumerable<DueSlot>`.

- File downloads take `.Produces(StatusCodes.Status200OK, contentType: "application/octet-stream")`.
- Profile images take `"image/*"`.
- An upload that returns `new { Key = … }` gets a named record, `public sealed record UploadedFileResponse(string Key)`,
  in `src/VCare.SharedKernel/Domain/UploadedFileResponse.cs`, so the schema has a name. Use it in
  place of the anonymous object.

Handlers keep returning `Task<IResult>`. Converting them all to typed-result unions is a bigger
rewrite than this task needs.

- [ ] **Step 4: Run it and watch it pass, then regenerate the contract and run `dotnet test`**

Run `VCARE_UPDATE_OPENAPI=1 dotnet test tests/VCare.Api.Tests --filter OpenApiContractTests`, then
`dotnet test`. Expected: every test passes. `git diff --stat -- postman/specs` shows the document
has grown its `components.schemas`.

- [ ] **Step 5: Commit**

```bash
git add -A src tests "postman/specs"
git commit -m "Say what every route returns so clients get typed responses" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After the last task

1. Run `dotnet test` and `scripts/migrations.sh check`. Both must be clean.
2. Open one pull request, "API for the office app", against `main` on chief-villager/VCare. The
   repository has write access now, so it doesn't need to come from a fork.
3. The phase 2 plan, the office app itself, is written once this one has merged. It starts from the
   regenerated `postman/specs/VCare.Api | v1/index.json`.
