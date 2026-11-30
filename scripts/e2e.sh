#!/usr/bin/env bash
# The end-to-end smoke test: the real API, on SQL Server and with its email caught by Mailpit,
# serving the built office app, driven by Playwright in Chromium. CI runs it the same way.
#
#   scripts/e2e.sh            # the whole suite
#   scripts/e2e.sh --headed   # arguments go to `playwright test`
#
# Needs Docker, the .NET 10 SDK with dotnet-ef, Node 22 with corepack, the clients workspace
# installed, Playwright's Chromium, and four free ports. However it ends, it stops the API,
# removes the containers and their data, and removes the copied app.
#
# A taken port moves with its variable, shown here with its default. The compose file reads
# them too, and every address below is derived from them:
#   E2E_API_PORT=8080  E2E_SQL_PORT=1433  E2E_SMTP_PORT=1025  E2E_MAILPIT_PORT=8025
set -euo pipefail

export E2E_API_PORT="${E2E_API_PORT:-8080}"
export E2E_SQL_PORT="${E2E_SQL_PORT:-1433}"
export E2E_SMTP_PORT="${E2E_SMTP_PORT:-1025}"
export E2E_MAILPIT_PORT="${E2E_MAILPIT_PORT:-8025}"
# Where the tests open the app and expect its emailed links to go. Always derived, so a value
# set on its own can't point the tests away from the API.
export E2E_BASE_URL="http://localhost:$E2E_API_PORT"
app_url="$E2E_BASE_URL"

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
wwwroot="$root/src/VCare.Api/wwwroot"
compose=(docker compose --file "$root/scripts/e2e/docker-compose.yml")
api_log="$(mktemp "${TMPDIR:-/tmp}/vcare-e2e-api.XXXXXX")"
api_pid=""

cleanup() {
  local status=$?
  if [[ -n "$api_pid" ]]; then
    kill "$api_pid" 2>/dev/null || true
    wait "$api_pid" 2>/dev/null || true
  fi
  if [[ $status -ne 0 && -s "$api_log" ]]; then
    echo "==> The API's log" >&2
    cat "$api_log" >&2
  fi
  echo "==> Cleaning up"
  "${compose[@]}" down --volumes --remove-orphans || true
  rm -rf "$wwwroot" "$api_log"
  exit "$status"
}
trap cleanup EXIT
# A signal ends the script through the EXIT trap, so it cleans up then too.
trap 'exit 130' INT
trap 'exit 143' TERM

# Every setting comes from the environment, as in the container, and all of them are test values.
# Production, as deployed: it loads no user secrets, and the API logs JSON.
export ASPNETCORE_ENVIRONMENT=Production
export ConnectionStrings__Default="Server=127.0.0.1,$E2E_SQL_PORT;Database=VCare;User Id=sa;Password=E2e_Test_Passw0rd!;TrustServerCertificate=True"
export Jwt__Key='e2e-only-signing-key-not-a-secret-0123456789abcdef0123456789abcdef'
export Jwt__Issuer=vcare-e2e
export Jwt__Audience=vcare-e2e
export Jwt__DurationInMinutes=15
export Hosting__BaseUrl="$app_url"
export Hosting__VerifyEmailPageUrl="$app_url/verify-email"
export Hosting__AcceptInvitePageUrl="$app_url/accept-invite"
export Hosting__ResetPasswordPageUrl="$app_url/reset-password"
export Smtp__Host=127.0.0.1
export Smtp__Port="$E2E_SMTP_PORT"
export Smtp__User=
export Smtp__Password=
export Smtp__FromAddress=noreply@vcare.test
export Smtp__FromName=VCare
export Smtp__UseSsl=false
# No test stores a file. Dummy credentials keep the S3 client from looking for real ones.
export Storage__BaseUrl=http://localhost
export Storage__BucketName=unused
export AWS_ACCESS_KEY_ID=e2e
export AWS_SECRET_ACCESS_KEY=e2e
export BackgroundJobs__Enabled=false
# corepack fetches the pinned pnpm on a fresh machine without asking.
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

if curl --silent --output /dev/null "$app_url"; then
  echo "Something is already answering on $app_url. Stop it, then run this again." >&2
  exit 1
fi

echo "==> Starting SQL Server and Mailpit"
"${compose[@]}" up --detach --wait

echo "==> Building the API"
dotnet build "$root/src/VCare.Api" --configuration Release

echo "==> Migrating the database"
"$root/scripts/migrations.sh" update --no-build --configuration Release

echo "==> Building the office app"
(cd "$root/clients" && corepack pnpm --filter @vcare/web build)
rm -rf "$wwwroot"
cp -R "$root/clients/web/dist" "$wwwroot"

echo "==> Starting the API on $app_url"
dotnet "$root/src/VCare.Api/bin/Release/net10.0/VCare.Api.dll" \
  --contentRoot "$root/src/VCare.Api" --urls "$app_url" >"$api_log" 2>&1 &
api_pid=$!

ready=""
for _ in {1..60}; do
  if ! kill -0 "$api_pid" 2>/dev/null; then
    echo "The API stopped before it was ready." >&2
    exit 1
  fi
  if curl --silent --fail --output /dev/null "$app_url/health/ready"; then
    ready=yes
    break
  fi
  sleep 1
done
if [[ -z "$ready" ]]; then
  echo "The API wasn't ready after 60 seconds." >&2
  exit 1
fi

echo "==> Running the end-to-end tests"
(cd "$root/clients" && corepack pnpm --filter @vcare/web exec playwright test "$@")
