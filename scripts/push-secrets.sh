#!/usr/bin/env bash
# Push the true secrets from .dev.vars to the Cloudflare Pages project "natasja".
# Never prints values. Local-only test flags are skipped.
#
# Plain settings (ADMIN_EMAILS, NOTIFY_EMAIL, RESEND_FROM, TURNSTILE_SITE_KEY,
# TURNSTILE_SECRET_KEY) live in wrangler.jsonc and deploy with the site. Do not
# store them as Cloudflare secrets with the same names: Pages rejects the
# deploy with "Binding name '...' already in use".
set -euo pipefail

cd "$(dirname "$0")/.."
ENV_FILE=".dev.vars"
PROJECT="natasja"

if [ ! -f "$ENV_FILE" ]; then
  echo "No .dev.vars file found. Copy .dev.vars.example to .dev.vars and fill in your keys." >&2
  exit 1
fi

ALLOWED_KEYS=(
  STRIPE_SECRET_KEY
  STRIPE_WEBHOOK_SECRET
  RESEND_API_KEY
  ADMIN_SESSION_SECRET
)

get_value() {
  local key="$1"
  # Last non-comment KEY=value line wins. Values may contain spaces, = and <>.
  grep -E "^${key}=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- || true
}

pushed=0
for key in "${ALLOWED_KEYS[@]}"; do
  value="$(get_value "$key")"
  # Strip one pair of surrounding single or double quotes if present.
  if [[ "$value" == \"*\" && "$value" == *\" ]]; then value="${value:1:${#value}-2}"; fi
  if [[ "$value" == \'*\' && "$value" == *\' ]]; then value="${value:1:${#value}-2}"; fi
  if [ -z "$value" ] || [[ "$value" == *"change-me"* ]] || [[ "$value" == *"..."* ]]; then
    continue
  fi
  # Never send the local mock values to Cloudflare.
  if [ "$value" = "sk_test_local_dummy" ] || [ "$value" = "whsec_local_test_secret" ]; then
    echo "  skip $key (local test value)"
    continue
  fi
  printf '%s' "$value" | npx wrangler pages secret put "$key" --project-name "$PROJECT" >/dev/null
  echo "  set $key"
  pushed=$((pushed + 1))
done

echo "Done. Pushed $pushed secret(s) to Cloudflare Pages project '$PROJECT'."
echo "Next: run 'npm run deploy' so the live functions pick up new secret values."
