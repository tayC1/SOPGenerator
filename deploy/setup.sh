#!/usr/bin/env bash
# CODEX server setup + updater. No source code needed on the server.
#
# First install (in an empty folder, e.g. ~/codex):
#   curl -fsSLO https://raw.githubusercontent.com/tayC1/SOPGenerator/main/deploy/setup.sh
#   chmod +x setup.sh && ./setup.sh
#
# Commands:
#   ./setup.sh                   first run: asks a few questions, writes .env, starts
#                                CODEX + its Postgres. Later runs: update to the newest
#                                image and restart. Config and data are kept.
#   ./setup.sh link EMAIL        print a one-time set-password link (password resets,
#                                adding people, accounts from before passwords existed)
#   ./setup.sh admin EMAIL       make an existing account super_admin
#   ./setup.sh examples EMAIL    add one example of each document type, owned
#                                by that account (in an "Examples" department)
#   ./setup.sh logs              follow the app logs
#   ./setup.sh stop              stop everything (data is kept)
#   ./setup.sh reset             DELETE all data and config, start over
#
# The database schema is created and migrated by the app container itself on
# every start (scripts/init-db.js), so there's nothing to run by hand.

set -euo pipefail

RAW_BASE="https://raw.githubusercontent.com/tayC1/SOPGenerator/main/deploy"

# Run from the script's own folder so .env / docker-compose.yml land next to it.
if [[ -f "${BASH_SOURCE[0]:-}" ]]; then cd "$(dirname "${BASH_SOURCE[0]}")"; fi

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
info() { printf '  %s\n' "$*"; }
die()  { printf '\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }

# Prompts read from the terminal directly so this also works when piped
# (curl ... | bash). With no terminal at all (automation), every question
# takes its default, and defaults can be preset via env vars.
if (exec < /dev/tty) 2>/dev/null; then HAVE_TTY=true; else HAVE_TTY=false; fi
ask() { # ask VAR "Question" "default"
  local reply=""
  if $HAVE_TTY; then read -r -p "  $2 [${3}]: " reply < /dev/tty || true; fi
  printf -v "$1" '%s' "${reply:-$3}"
}

random_hex() {
  if command -v openssl >/dev/null; then openssl rand -hex 32
  else od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; fi
}

compose() { docker compose "$@"; }

check_prereqs() {
  command -v docker >/dev/null || die "Docker isn't installed. See https://docs.docker.com/engine/install/"
  docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is missing (the 'docker compose' plugin)."
  docker info >/dev/null 2>&1 || die "Can't talk to Docker. Is it running? If it's a permissions error, run: sudo usermod -aG docker \$USER  (then log out and back in)"
}

fetch_compose_file() {
  # Always grab the latest compose file so updates can change it. Your
  # settings live in .env, which this never touches.
  if curl -fsSL "$RAW_BASE/docker-compose.yml" -o docker-compose.yml.new; then
    mv docker-compose.yml.new docker-compose.yml
  else
    rm -f docker-compose.yml.new
    [[ -f docker-compose.yml ]] || die "Couldn't download docker-compose.yml from $RAW_BASE"
    info "(couldn't fetch the latest docker-compose.yml, using the existing one)"
  fi
}

write_env() {
  bold "First-time setup"
  info "Press Enter to accept the [default]. You can edit .env later and re-run ./setup.sh."
  echo

  local ip port base_url signup node_env
  ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  ask port     "Port to serve CODEX on" "${CODEX_PORT:-3000}"
  ask base_url "URL you'll open CODEX at (use your https:// tunnel URL if you have one)" "${BASE_URL:-http://${ip:-localhost}:$port}"
  echo
  info "The first account created becomes the admin. After that, people join via invite"
  info "links (Settings > Team Members), unless you open sign-up to anyone."
  ask signup "Let anyone with the URL create an account? (y/n)" "${ALLOW_SIGNUP:-n}"
  case "$signup" in [yY]*|true) signup=true ;; *) signup=false ;; esac

  # Production session cookies are HTTPS-only, so over plain http you'd never
  # stay signed in.
  if [[ "$base_url" == https://* ]]; then node_env=production; else node_env=development; fi

  umask 077   # .env holds secrets: owner-only
  cat > .env <<EOF
# CODEX settings. Edit, then run ./setup.sh to apply.

# --- Server ---
CODEX_PORT=$port
# Pin a specific build to roll back, e.g. ghcr.io/tayc1/codex:sha-abc1234
CODEX_IMAGE=ghcr.io/tayc1/codex:latest

# --- App ---
BASE_URL=${base_url%/}
# true = anyone who can reach the site can create an account.
# false = invite links only (the first account on a fresh install is always allowed).
ALLOW_SIGNUP=$signup
# production = HTTPS-only session cookies. Set automatically from BASE_URL.
NODE_ENV=$node_env
SESSION_SECRET=$(random_hex)

# --- Database ---
# Postgres only reads this the first time it creates its data volume.
# Changing it afterwards breaks the app's DB connection, so leave it alone.
POSTGRES_PASSWORD=$(random_hex)

# --- Optional: Chrome extension ---
# The ID ./pack.sh prints when you build the extension for this server.
# EXTENSION_IDS=

# --- Optional: Slack /codex command ---
# SLACK_BOT_TOKEN=
# SLACK_SIGNING_SECRET=
EOF
  echo
  info "Saved settings to $(pwd)/.env"
}

wait_until_healthy() {
  local id status i
  id="$(compose ps -q app)"
  [[ -n "$id" ]] || die "The app container didn't start. Check: ./setup.sh logs"
  printf '  Waiting for CODEX to come up'
  for i in $(seq 1 60); do
    status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || echo unknown)"
    case "$status" in
      healthy) echo " ready."; return 0 ;;
      exited|dead) echo; compose logs --tail 40 app; die "The app crashed on startup (logs above)." ;;
    esac
    printf '.'; sleep 3
  done
  echo; compose logs --tail 40 app
  die "CODEX didn't report healthy within 3 minutes (logs above)."
}

up() {
  check_prereqs
  local first_run=false
  [[ -f .env ]] || first_run=true
  fetch_compose_file
  $first_run && write_env

  bold "Pulling the latest CODEX image"
  if ! compose pull; then
    die "Couldn't pull the image. If it says 'denied' or 'unauthorized', the image on GitHub is still private: make it public (GitHub > Packages > codex > Package settings > Change visibility), or run 'docker login ghcr.io' with a token that has read:packages."
  fi

  bold "Starting CODEX"
  compose up -d --remove-orphans
  wait_until_healthy
  docker image prune -f >/dev/null 2>&1 || true   # clear out old image layers

  local base_url; base_url="$(grep -E '^BASE_URL=' .env | cut -d= -f2-)"
  echo
  bold "CODEX is running at $base_url"
  if $first_run; then
    cat <<EOF

  Next steps:
  - Open ${base_url}/login and create your account. The first one becomes the admin.
  - Create your departments in Admin Portal > Team Pages (there are none by default).
  - Add people from Settings > Team Members (gives you a link to send them),
    or: ./setup.sh link them@example.com
  - Forgot a password? ./setup.sh link you@example.com prints a reset link.
  - Update later: ./setup.sh
EOF
  fi
}

password_link() {
  local email="${1:-}"
  [[ -n "$email" ]] || die "Usage: ./setup.sh link someone@example.com"
  compose exec -T app node scripts/password-link.js "$email"
}

make_admin() {
  local email="${1:-}"
  [[ -n "$email" ]] || die "Usage: ./setup.sh admin you@example.com"
  # Fed through stdin so psql's :'email' quoting handles the value safely.
  local out
  out="$(printf "UPDATE users SET role = 'super_admin' WHERE lower(email) = lower(:'email');\n" \
    | compose exec -T db psql -U codex -d codex -v ON_ERROR_STOP=1 -v email="$email")"
  if [[ "$out" == "UPDATE 0" ]]; then
    die "No account for $email yet. Create it first (./setup.sh link $email), then re-run this."
  fi
  echo "$email is now a super_admin."
}

seed_examples() {
  local email="${1:-}"
  [[ -n "$email" ]] || die "Usage: ./setup.sh examples you@example.com"
  compose exec -T app node scripts/seed-examples.js "$email"
}

reset_all() {
  bold "This deletes ALL CODEX data (every SOP, user, and setting) and .env."
  local confirm
  read -r -p "  Type 'delete' to confirm: " confirm < /dev/tty || true
  [[ "$confirm" == "delete" ]] || die "Cancelled."
  compose down -v
  rm -f .env
  echo "Done. Run ./setup.sh to start fresh."
}

case "${1:-up}" in
  up|install|update) up ;;
  link)              password_link "${2:-}" ;;
  admin)             make_admin "${2:-}" ;;
  examples)          seed_examples "${2:-}" ;;
  logs)              compose logs -f app ;;
  stop)              compose down ;;
  reset)             reset_all ;;
  -h|--help|help)    sed -n '2,23p' "$0" ;;
  *)                 die "Unknown command '$1'. Try: ./setup.sh help" ;;
esac
