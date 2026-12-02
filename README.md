# CODEX

> **Heads-up: CODEX has been rebranded (Nov 2026).** `main` is now a neutral, standalone version of the project: new graphite/indigo palette, new logo, and no organization-specific names, domains, or defaults anywhere in the code.
>
> - **Want the original look?** The [`legacy`](https://github.com/tayC1/SOPGenerator/tree/legacy) branch is frozen at the last pre-rebrand commit (`31f7d1c`) with the original UI, colors, and icons. It won't get new work.
> - **Sign-in is now email + password** (Google sign-in was removed in Nov 2026). Accounts from the Google era keep their data but need a one-time set-password link. See [Accounts and sign-in](#accounts-and-sign-in).
> - **Deploying `main`?** The extension, Safari app, and Slack manifest point at the placeholder `codex.example.com` until you swap in your real domain. See [Configuration](#configuration).
> - **Just want to try it?** There's a Docker setup for a self-hosted demo. See [Run a local demo with Docker](#run-a-local-demo-with-docker).

A full-featured Knowledge Base/SOP builder. CODEX has two halves that work together:

- **A Chrome Extension** that records clicks and screenshots as you work, then lets you turn that recording into a polished, editable SOP.
- **A web app** (hosted on Railway) where signed-in teammates browse the knowledge base, view SOPs by team, manage their profile, and — for admins — assign departments and edit team pages.

Signing in (email + password) links the two together: SOPs you record and publish from the extension show up on the website under your account and your team's page, and vice versa.

## Features

**Recording (extension)**
- ✅ Click recording with metadata (element text, tag, page title, URL)
- ✅ Screenshot after every click, with a visual "Recording…" indicator while active
- ✅ Recording state survives the browser killing the extension's service worker mid-session — nothing is lost to Chrome's idle timeout
- ✅ Rich review/edit UI — reorder, delete, insert warnings/tips/flags/manual steps anywhere, auto-generated title & summary
- ✅ Built-in screenshot editor — redact, blur, crop, or reposition the click marker before publishing
- ✅ Publish straight to the knowledge base, or export as a standalone Markdown file

**Knowledge base (website)**
- ✅ Email + password sign-in with invite links, bridged automatically into the extension
- ✅ Dashboard of your own SOPs, filterable by category
- ✅ Per-team pages: description, important links, team lead, member list, and that team's SOPs
- ✅ Public "Browse" gallery of every SOP, no sign-in required
- ✅ A given SOP can be edited later (steps, screenshots, title, category) and re-saved in place
- ✅ Settings page: edit your profile, set a default category, see your teammates, invite new people by email
- ✅ Admin portal: create departments, assign users to (multiple) departments, edit each team's lead/description/links

**Slack app**
- ✅ `/codex <search terms>` — searches SOPs from any channel and returns an ephemeral list only you can see
- ✅ `/codex share` (or `/codex share <search terms>`) — browse/share without knowing exact search terms, defaulting to the 8 most recent SOPs
- ✅ **Share to channel** button posts the SOP publicly to the channel; **Open in CODEX** deep-links to the full SOP on the website
- ✅ Slack identity is mapped to a CODEX account by email — no separate sign-in inside Slack

## Getting Started (for beta testers)

1. **Get an account.** Ask an admin for an invite link (Settings → Team Members), open it, and set your password. If the site has open sign-up turned on, you can create an account from the sign-in page instead.
2. **Install the extension.** Until it's on the Chrome Web Store, your admin hands out a zip built with `./pack.sh` (see [Packing the extension](#packing-the-extension-for-your-server)):
   - Unzip it somewhere it can stay. Chrome loads the extension from that folder, so don't delete it.
   - Go to `chrome://extensions/` and turn on **Developer mode** (top-right toggle)
   - Click **Load unpacked** and pick the unzipped `codex` folder
   - The CODEX icon appears in your toolbar (pin it from the puzzle-piece menu)
3. **Sign in on the website:** visit your CODEX site and sign in with your email and password. This automatically links your session to the extension — you don't sign in separately inside the extension itself.
4. You're set up.

**Updating:** when there's a new zip, replace the folder's contents with it, then click the reload icon on CODEX's card in `chrome://extensions/`.

> Chrome shows a "Developer mode extensions" notice for anything loaded this way. That's expected for an extension that isn't from the Web Store, not a sign something's broken.

## Beta

CODEX is in active beta — things will change, and you may run into rough edges. If you hit a bug, something looks broken, or a feature doesn't behave the way you'd expect:

- Open an issue on the [GitHub Issues page](https://github.com/tayC1/SOPGenerator/issues)
- Include what you were doing, what you expected to happen, and what actually happened — a screenshot helps a lot

That's the one place to report anything, big or small.

## Usage

### Recording a workflow

1. Click the CODEX icon to open the popup
2. Click **Record** to begin
3. A red "Recording…" indicator appears in the top-right corner
4. Proceed through the workflow as normal — each click is captured
5. Click **Stop & Review** when finished

### Reviewing and editing

A new tab opens with every captured step. From there you can:
- Edit the auto-generated title/summary, or regenerate them from the current steps
- Edit any step's description inline
- Insert a warning, tip, flag, or manual step at any point (hover the thin line between steps)
- Open the screenshot editor on any step to redact, blur, crop, or move the click marker
- Delete steps you don't want

### Publishing to the knowledge base

From the Export ▾ menu, choose **Push to Codex** — pick a category, and it uploads to the backend under your account, tagged to that team. You need to be signed in on the website first (see Getting Started); if you're not, you'll get a prompt to sign in instead.

Prefer a plain file instead? **Download as .MD** exports a standalone Markdown file with screenshots embedded inline — nothing is uploaded.

### Editing a published SOP

From your dashboard, click **EDIT** on any SOP you own. It reopens the same rich editor (now titled "Edit Steps") with that SOP's existing steps loaded — the Export menu is replaced with a single **Save** button that updates that SOP in place instead of creating a new one.

### Browsing the knowledge base

- **My Dashboard** — your own SOPs, filterable by category
- **Team pages** (`/team/<name>`) — a given team's description, links, lead, members, and SOPs
- **Browse** — every published SOP, publicly viewable, no sign-in required
- **Settings** — your profile, default category, teammates, and invites
- **Admin Portal** (admins only) — create departments (super admins), assign them to users, edit team descriptions/leads/links. A fresh install starts with no departments.

## Slack app

CODEX also ships as a Slack app (`/codex`), so teammates can search and share
SOPs without leaving Slack — a `/giphy`-style flow on top of the same backend.
It's a separate integration from the Chrome extension and website; a Slack
user is linked to their CODEX account by matching email via
Slack's `users.info`, not by a signed-in session.

- `/codex <search terms>` searches `title`, `description`, `content`, and
  `tag` across SOPs and replies with up to 8 results, visible only to you
- `/codex share` (or `/codex share <search terms>`) lists the most recent
  SOPs instead of requiring exact search terms
- Each result has **Share to channel** (posts it publicly to the channel)
  and **Open in CODEX** (deep-links to the SOP on the website)
- If your Slack email doesn't match a CODEX account, you're told to sign in
  at the website first — the slash command does nothing further until you do

Search is workspace-wide rather than scoped to your CODEX departments — see
[`slack/README.md`](slack/README.md) for that known scope gap, plus the full
setup guide (Slack app manifest, required env vars, and local testing with
ngrok).

## Admin CLI

A `codex` command-line tool (`cli/`) is the terminal equivalent of the admin
pages — add/deactivate users, change roles, manage departments — for
onboarding someone before they've signed in, or when the web app itself
isn't reachable. It talks directly to the Postgres database, bypassing
HTTP/session auth, so whoever runs it has full access.

Install via Homebrew:

```
brew tap tayC1/codex https://github.com/tayC1/SOPGenerator
brew install tayC1/codex/codex
```

Then set `DATABASE_URL` in `~/.codex.env`. See [`cli/README.md`](cli/README.md)
for the full command list, local dev setup (`npm link`), and the formula
itself at [`Formula/codex.rb`](Formula/codex.rb).

## Architecture

```
extension/                         Backend (Railway)
├── manifest.json                  ├── server.js       (Express, routes, sessions)
├── background.js  (service worker)├── auth.js          (sessions, set-password links)
├── content.js      (click capture)├── db.js            (Postgres connection)
├── popup.html/js   (record UI)    ├── schema.sql       (idempotent migrations)
├── review.html                    ├── routes/sops.js   (SOP CRUD)
├── scale.js        (review/edit UI, screenshot editor, publish/save)
├── config.js        (points at the hosted backend URL)
└── Icons/            (copy of root Icons/, also served by the backend at /icons)

Website (public/)                  Admin tooling
├── index.html       (landing / sign-in)
├── welcome.html      (post-sign-in onboarding)
├── dashboard.html    (My SOPs)
├── teamlanding.html  (per-team page)
├── sop.html          (single SOP view)
├── browse.html       (public gallery)
├── settings.html     (profile / teammates / invites)
├── login.html         (sign in / create account / set password)
└── admin.html         (department + team page management)   scripts/password-link.js
                                                                (set-password / reset links)

cli/                                 Formula/
├── bin/codex.js      (admin CLI - own package.json,           └── codex.rb   (Homebrew formula for the CLI,
│                       installable standalone)                               points at cli/)
└── lib/db.js          (Postgres connection, separate from
                         the server's db.js)

slack/                              slack-manifest.yml
├── commands.js       (/codex slash command handler)          (Slack app manifest — slash command +
├── interactions.js   (Share to channel button handler)        interactivity config, used at install time)
├── blocks.js         (Block Kit message builders)
└── verify.js         (X-Slack-Signature request verification)
```

### Configuration

Nothing about the deployment is hard-coded on the server — set these env vars (e.g. in Railway):

| Variable | Purpose |
|---|---|
| `BASE_URL` | Public URL of the site (e.g. `https://codex.example.com`). Used in invite/reset links and as the allowed CORS origin. |
| `SESSION_SECRET` | Signs session cookies. Use a long random value (`openssl rand -hex 32`). |
| `DATABASE_URL` | Postgres connection string. |
| `ALLOW_SIGNUP` | `true` lets anyone who can reach the site create an account. Default: invite links only. |
| `NODE_ENV` | `production` makes session cookies HTTPS-only. Use `development` when serving over plain `http://`. |
| `EXTENSION_IDS` | Comma-separated Chrome extension IDs allowed to call the API, in addition to the original Web Store ID. `./pack.sh` prints yours. |

The extension, Safari app, and Slack manifest ship with `codex.example.com` as a placeholder. For the Chrome extension, `./pack.sh` swaps it for your server's address in the packaged copy (below). For the others, replace it with your real domain in `extension/config.js`, `extension/manifest*.json`, `extension/content.js`, `extension/popup.*`, `extension/scale.js`, `slack-manifest.yml`, and `safari-extension/CODEX/Shared (App)/ViewController.swift`. Then re-sync the Safari copy (`safari-extension/CODEX/Shared (Extension)/Resources`), and set your own bundle ID in place of `com.example.codex` in Xcode.

### Accounts and sign-in

Sign-in is email + password. Passwords are hashed with scrypt (built into Node, see `lib/passwords.js`), failed attempts are rate-limited, and there's no email sending. People get in one of three ways:

1. **The first account on a fresh install** can be created from `/login` and becomes `super_admin`.
2. **Invite links.** Settings → Team Members → *Invite someone* gives you a one-time link to send them. It expires in 7 days and stops working once used. They open it, set a name and password, and they're in.
3. **Open sign-up**, only if `ALLOW_SIGNUP=true`.

**Forgot password / accounts from the Google sign-in era:** these accounts still exist with all their SOPs, but have no password. Run `node scripts/password-link.js someone@example.com` (or `./setup.sh link someone@example.com` on Docker) to print a set-password link. Using a link signs that account out everywhere else. Signed-in users can change their own password in Settings.

### How sign-in reaches the extension

The extension has no sign-in UI of its own. Instead: you sign in on the website (session cookie), the website requests a token via `/auth/extension-token`, then hands it to the extension with `chrome.runtime.sendMessage` (allowed via `externally_connectable` in `manifest.json`, scoped to the production domain). The extension stores that token and attaches it as a Bearer token on every API call from then on. Signing out on the website also tells the extension to forget it.

## Run a local demo with Docker

Every push to `main` builds a Docker image and publishes it to `ghcr.io/tayc1/codex` (see `.github/workflows/docker-publish.yml`). It's built for both x86 and ARM. A server never needs the source code, just two files from `deploy/`.

**Install** (any Linux box with Docker + the Compose plugin):

```bash
mkdir ~/codex && cd ~/codex
curl -fsSLO https://raw.githubusercontent.com/tayC1/SOPGenerator/main/deploy/setup.sh
chmod +x setup.sh && ./setup.sh
```

`setup.sh` asks a few questions (port, URL, whether to allow open sign-up) and writes `.env` with a generated session secret and database password. It then downloads `docker-compose.yml`, pulls the image, starts CODEX and its own Postgres, and waits until the app reports healthy. The app container creates and migrates the database schema itself on every start (`scripts/init-db.js`), so there's no database setup to do.

| Command | What it does |
|---|---|
| `./setup.sh` | First run: install. After that: update to the newest image and restart (config + data kept). |
| `./setup.sh link you@example.com` | Print a one-time set-password link (resets, adding people, old Google-era accounts). |
| `./setup.sh admin you@example.com` | Make an existing account `super_admin`. |
| `./setup.sh examples you@example.com` | Add one example of each document type (recorded SOP, reference document, PDF import) to an "Examples" department, owned by that account. Safe to re-run. |
| `./setup.sh logs` / `stop` | Follow app logs / stop everything (data kept). |
| `./setup.sh reset` | Delete all data and `.env` and start over (asks for confirmation). |

To change settings, edit `.env` and re-run `./setup.sh`. To roll back, set `CODEX_IMAGE=ghcr.io/tayc1/codex:sha-<commit>` in `.env`.

**Signing in.** Open `<BASE_URL>/login`. On a fresh install it asks you to create the first account, which becomes the admin. Add people from Settings → Team Members, or with `./setup.sh link them@example.com`.

Plain `http://<server-ip>:3000` works fine, and `setup.sh` sets `NODE_ENV=development` for it so the session cookie sticks. Passwords cross the network unencrypted that way, though, so put CODEX behind HTTPS (e.g. a Cloudflare Tunnel) before using it anywhere but your own LAN. With an `https://` `BASE_URL`, `setup.sh` uses `production` mode.

**Testing an unpublished build:** run `docker build -t codex:local .` from the repo root, set `CODEX_IMAGE=codex:local` in `.env`, and start it with `docker compose up -d`. Don't use `./setup.sh` for this, because it always pulls from the registry.

The Chrome extension isn't served by the demo (`/extension/codex.crx` returns 404). Build one for it with `./pack.sh` on your own machine (next section).

### Packing the extension for your server

```bash
./pack.sh https://codex.yourdomain.com     # or http://<server-ip>:8101 for LAN testing
```

Run from a checkout of this repo (needs Node). It copies `extension/`, points every `codex.example.com` reference at your address (the committed source isn't touched), and writes to `dist/`:

- **`codex-<version>.zip`**: the one to hand out. Unzip → `chrome://extensions` → Developer mode → **Load unpacked**. Works on every OS.
- **`codex.crx`**: the signed package. Chrome on Windows and macOS won't install a `.crx` from outside the Web Store unless the machine is managed by policy, so most people can't use this one. It's fine on Linux, or for force-installing through Chrome management.

The first run creates `extension-key.pem` (gitignored). That key decides the extension ID, so **back it up**: a different key means a different ID, and every copy you've handed out would need reinstalling. The script prints the ID. Add it to the server's `.env` as `EXTENSION_IDS=<id>` and re-run `./setup.sh` there, or the server will reject the extension's requests.

To ship an update, bump `version` in `extension/manifest.json` and run `./pack.sh` again. The ID stays the same as long as the key does.

## Troubleshooting

**"Email or password is incorrect" but you're sure it's right**
- Your account may not have a password yet (invited, or created back when sign-in used Google). Ask an admin for a set-password link.
- After 20 failed attempts in 15 minutes, sign-in is paused for that IP. Wait it out.

**Signed in, but bounced back to the sign-in page**
- Over plain `http://`, `NODE_ENV` must be `development`. `production` session cookies only work over HTTPS.

**Extension shows "Please sign in" when trying to publish**
- Sign in on the website first (see Getting Started) — the extension picks up the session automatically. If you were already signed in and it's still not picking it up, try reloading the extension at `chrome://extensions`.

**Recording isn't working**
- Confirm the extension has permission to run on the site
- Try refreshing the page after clicking Record
- Check the page's developer console for errors

**Screenshots are black or blank**
- Can happen on protected pages (banking sites, etc.) due to Chrome's screenshot restrictions

**Review page won't open**
- Confirm at least one step has been captured
- Check that pop-ups aren't blocked for the extension

## Security & privacy

- Email + password sign-in: scrypt-hashed passwords, rate-limited attempts, invite-only by default, and one-time set-password links stored only as hashes
- Recorded steps and screenshots are stored locally in `chrome.storage.local` until you publish — publishing sends them to the hosted backend under your account, where they're stored in Postgres and become visible per the SOP's team/category
- The extension only ever captures tabs you're actively recording in, never in the background
- You can clear an in-progress recording at any time from the popup

## Limitations

- Cannot record clicks on Chrome UI elements or other extensions
- Sites with strict CSP (Content Security Policy) may block recording
- Screenshot capture is subject to Chrome's built-in restrictions
- Not published to the Chrome Web Store yet — install by sideloading the packed `.crx` (see Getting Started)

## Future enhancements

Planned or potential additions:
- Pause/resume recording
- Keyboard input recording
- Chrome Web Store distribution
- PDF export format
- iPad/warehouse-floor support

---

**Built to streamline SOP documentation. 📋**

## Copyright

© 2026 Taylor Giba. All rights reserved.
