#!/usr/bin/env bash
# Packs the Chrome extension for handing out before it's on the Chrome Web
# Store, pointed at your own CODEX server.
#
#   ./pack.sh https://codex.yourdomain.com
#   ./pack.sh http://192.168.1.50:8101        (local demo, test use only)
#
# Writes to dist/:
#   codex-<version>.zip   unzip, then chrome://extensions > Developer mode >
#                         Load unpacked. Works on every OS. Use this one.
#   codex.crx             signed package. Chrome on Windows/macOS refuses
#                         .crx files from outside the Web Store unless the
#                         machine is managed by policy; fine on Linux.
#
# Both get the same extension ID, derived from extension-key.pem (created on
# first run, gitignored). Keep that file: a new key means a new ID, and every
# copy you've handed out would need reinstalling.
#
# The server must allow that ID: add EXTENSION_IDS=<id> to its .env (this
# script prints the exact line), then restart it (./setup.sh on the server).

set -euo pipefail
cd "$(dirname "$0")"

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
warn() { printf '\033[33m%s\033[0m\n' "$*"; }
die()  { printf '\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }

case "${1:-}" in -h|--help) sed -n '2,20p' "$0"; exit 0 ;; esac

command -v node >/dev/null || die "Node.js isn't installed (needed to sign the package)."

server_url="${1:-${CODEX_SERVER_URL:-}}"
if [[ -z "$server_url" && -t 0 ]]; then
  read -r -p "Your CODEX server's address (e.g. https://codex.yourdomain.com): " server_url
fi
[[ -n "$server_url" ]] || die "Usage: ./pack.sh https://your-codex-server"
server_url="${server_url%/}"
# A bare domain means https://. The packer re-checks this and rejects paths.
[[ "$server_url" == *://* ]] || server_url="https://$server_url"

if [[ ! -d node_modules/crx || ! -d node_modules/archiver ]]; then
  bold "Installing build dependencies (npm ci)"
  npm ci --silent
fi

# The signing key is what fixes the extension ID. Generated once, then reused.
if [[ -z "${EXTENSION_SIGNING_KEY:-}" && ! -f extension-key.pem ]]; then
  bold "No extension-key.pem yet, creating one"
  (umask 077 && node -e '
    const { generateKeyPairSync } = require("crypto");
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    process.stdout.write(privateKey);
  ' > extension-key.pem)
  warn "  Back up extension-key.pem somewhere safe (a password manager works)."
  warn "  Lose it and the next build gets a different ID, so every installed copy"
  warn "  stops talking to your server until it's reinstalled."
  echo
fi

bold "Packing the extension for $server_url"
out="$(EXTENSION_SERVER_URL="$server_url" node scripts/pack-extension.js 2>&1)" || die "${out#Extension packing failed: }"
echo "$out"

ext_id="$(sed -n 's/.*(id: \([a-p]\{32\}\)).*/\1/p' <<<"$out")"
version="$(sed -n 's/^Packed extension v\([^ ]*\).*/\1/p' <<<"$out")"
[[ -n "$ext_id" ]] || die "Couldn't read the extension ID from the packer's output."

echo
bold "Extension ID: $ext_id"
cat <<EOF

1. Let your server accept this extension. In the server's .env, add:

     EXTENSION_IDS=$ext_id

   then run ./setup.sh there to restart. (Already did this for an earlier
   build with the same extension-key.pem? Then you're set.)

2. Hand out dist/codex-$version.zip. To install:
     - Unzip it somewhere it can stay (Chrome loads it from that folder).
     - Open chrome://extensions, turn on Developer mode (top right).
     - Click "Load unpacked" and pick the unzipped "codex" folder.
     - Sign in on $server_url; the extension picks up the session.

   Updating: bump "version" in extension/manifest.json, run ./pack.sh again,
   have people replace the folder's contents and click the reload icon
   on chrome://extensions.

EOF
if [[ "$server_url" == http://* ]]; then
  warn "Heads up: $server_url is plain http. Fine for testing on your own network,"
  warn "but the Web Store build will need your https:// address."
fi
