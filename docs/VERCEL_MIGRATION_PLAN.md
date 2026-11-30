# Plan: Railway → Vercel (+ Vercel Passport auth)

Status: **planning** — no code has changed yet. Phases 1–3 can start right away
on any paid Vercel plan. Phase 4 (Passport) needs a Vercel **Enterprise** team.

---

## What Vercel changes for this app

Most of the Express app runs on Vercel Functions (Fluid compute) as is. The
issues below were found by auditing `server.js`, `routes/sops.js`, the extension
and the build scripts.

| # | Issue | Why it breaks on Vercel | Severity |
|---|---|---|---|
| 1 | **Screenshots are base64 inside `steps` JSON.** The extension POSTs the whole SOP in one request (`express.json({ limit: '50mb' })`), and `GET /sops/:id` returns it the same way. | Function request **and** response bodies are capped at ~4.5 MB. A 15–20 step SOP (JPEG q80, ~200–400 KB each) goes over, so both publishing and viewing fail. | **Blocker** |
| 2 | **PDF import** sends PDFs up to 30 MB as base64 JSON (`MAX_PDF_BYTES`). | Same 4.5 MB limit. | **Blocker** |
| 3 | **`/icons` is served from `Icons/` via `express.static`.** | Vercel serves only `public/**` statically. `express.static` mounts aren't used, so every favicon, logo and app icon 404s. | High |
| 4 | **Page routes call `res.sendFile('public/*.html')`.** | `public/` files live on the CDN and aren't reliably included in the function bundle. | High |
| 5 | **`/extension/codex.crx` and `updates.xml` are read from `dist/`** at runtime. | There's no persistent disk, and build output under `dist/` isn't bundled into the function. | Medium |
| 6 | **`express-rate-limit` uses its default in-memory store.** | Each function instance counts on its own, so the limits don't really hold. | Medium |
| 7 | **`pg.Pool` is created at module load.** | This works, but serverless instances need a pooled connection string and pool cleanup (`attachDatabasePool`) to avoid running out of connections. | Medium |
| 8 | Railway-specific docs and comments (README, `slack/README.md`, `schema.sql`, `pack-extension.js`). | Cosmetic. | Low |

No problems found with: sessions in Postgres (`connect-pg-simple`), Slack signature
checks on raw bodies, outbound `fetch` calls, `mupdf` (WASM, well within bundle
limits), or the extension Bearer-token flow.

---

## Phase 1 — Make the codebase Vercel-ready (still deployable to Railway)

Everything here also works on Railway, so it can ship before the move.

1. **Screenshots → Vercel Blob** (biggest piece of work)
   - New endpoint `POST /uploads/token` that wraps `handleUpload` from
     `@vercel/blob/client`. It authenticates the session cookie **or** the
     extension Bearer token in `onBeforeGenerateToken`, allows only
     `image/jpeg|png|webp` and `application/pdf`, and uses random suffixes.
   - Extension (`scale.js`) and web editor (`new-document.html`): upload each
     screenshot straight to Blob before saving, then send `screenshotUrl`
     instead of base64 `screenshot`. Request bodies drop to a few KB.
   - All renderers (`sop.html`, `scale.js` edit mode, Markdown export, Slack
     blocks) read `screenshotUrl`, and still read the legacy `screenshot`
     field, so old SOPs keep working during the move.
   - `scripts/migrate-screenshots-to-blob.js`: walks every `sops.steps` and
     `sop_revisions` row, uploads the base64 images, and rewrites them as URLs.
     Idempotent, with a dry run by default.
   - CSP: add the Blob host (`*.public.blob.vercel-storage.com`) to `imgSrc`.
   - Decide: **public** Blob URLs (unguessable, simple) or **private** Blob
     plus a signed proxy route. If SOP screenshots can contain sensitive
     info, private is safer. See open questions.
2. **PDF import via Blob**: the browser uploads the PDF to Blob, then
   `POST /sops/import-pdf { blobUrl }`; the server fetches it and runs mupdf.
   Delete the blob afterward.
3. **Static assets**: move `Icons/` → `public/icons/` (lowercase, so `/icons/...`
   URLs don't change). The extension build copies from there.
4. **Page routes** → `vercel.json` rewrites (`/dashboard` → `/dashboard.html`,
   `/team/:category` → `/teamlanding.html`, …). The `/` "signed-in users go to
   the dashboard" redirect moves into `index.html` (it already calls `/auth/me`).
   Keep the Express routes for local dev.
5. **Extension distribution**: the welcome page already links to the
   **Chrome Web Store**. Recommend making that the only channel and retiring
   self-hosted `.crx` + `updates.xml`. If you need both, the build writes them
   into `public/extension/`.
6. **Rate limiting**: move to a shared store (Upstash Redis via the Marketplace,
   with `rate-limit-redis`), or replace with Vercel Firewall rate-limit rules.
7. **DB pool**: `attachDatabasePool(pool)` from `@vercel/functions`, plus the
   provider's pooled connection string.
8. **Entrypoint**: `server.js` → `module.exports = app` and only call
   `app.listen` when run directly. That keeps `npm start` working locally and
   lets Vercel's Express detection take over in production.

## Phase 2 — Database

- Provision **Neon Postgres** from the Vercel Marketplace, so env vars are
  injected for each environment and preview branches can get their own DB
  branch. Put it in the same region as the functions (e.g. `iad1`).
- `pg_dump` Railway → `pg_restore` Neon, including the `session` table and
  migrations bookkeeping. Then run `npm run migrate` against Neon to confirm
  it's a no-op.
- Run the Phase 1 screenshot migration **after** the restore, against Neon.

## Phase 3 — Deploy and cut over

1. `vercel link`. Set env vars: `BASE_URL`, `WORKSPACE_DOMAIN`, `SESSION_SECRET`,
   `GOOGLE_CLIENT_ID/SECRET`, `SLACK_*`, `CODEX_BASE_URL`, `BLOB_READ_WRITE_TOKEN`
   (auto-set when Blob is connected), `DATABASE_URL` (auto-set by Neon).
2. Deploy a preview and smoke-test it: sign-in, record → publish from the
   extension, view a large SOP, PDF import, Slack `/codex`, admin pages.
3. Add your domain in Vercel. Update the Google OAuth redirect URI, the Slack
   manifest URLs, and the extension's `config.js`/`manifest.json` placeholders
   (`codex.example.com`) to the real domain.
4. Cutover: pause writes, take a final dump and restore, switch DNS, then
   watch runtime logs. Keep Railway running read-only for about a week, then
   decommission it.

## Phase 4 — Vercel Passport (requires Enterprise)

**What Passport is:** platform-level login. Vercel redirects anyone without a
session to your OIDC identity provider **before any request reaches the app**,
then forwards a signed identity token (`x-vercel-oidc-passport-token`) that the
app reads with `@vercel/passport` → `getIdentity(req.headers)`.

### Setup (dashboard, Owner role)
1. In your IdP, create an OIDC web app with redirect URI `https://connect.vercel.com/callback`.
2. Vercel → Connect → new **OAuth** app → *Bring Your Own* → issuer → Discover → client ID/secret.
3. Project → Passport settings → select that Connect app → Save.

### App changes
- `AUTH_PROVIDER=google|passport` switch, so both work during the move.
- Passport middleware: `getIdentity(req.headers)` → look up the user by a new
  `users.passport_sub` column (keyed on `sub`, as Vercel recommends — not
  email). On the first visit, link to an existing user by verified email, or
  create one. Then populate `req.user` the same way the session does today.
- The existing `/auth/extension-token` bridge keeps working: the website is
  now Passport-authenticated and still mints the extension's Bearer token.
- Local dev: `getIdentity()` returns a built-in test user
  (`test-user@passport.local`) when `VERCEL_ENV` is unset, so the dev server
  gets signed-in pages for free. Seed that user as an admin locally.
- Make sure System Environment Variables are exposed to functions. Without
  `VERCEL_ENV`, production would fall back to the test identity.

### Consequences to accept or work around
| Area | Impact | Mitigation |
|---|---|---|
| Public **Browse** page | Passport has **no path exclusions**, so the whole site requires login. | Accept it (internal tool), or run a second, unprotected project for public SOPs. |
| **Slack** `/codex` webhooks | Slack has no Passport session and would be blocked. | Append `?x-vercel-protection-bypass=<secret>` to both Slack URLs. Signature checks still apply. |
| **Chrome extension** API calls | The extension sends a Bearer token, not a Passport session. Not documented either way. | Spike first: does `credentials: 'include'` send the `_vercel_passport` cookie from the extension? If not, use a separate unprotected API domain or project. |
| Extension **auto-update** from your domain | Chrome's updater can't log in. | Distribute via the Chrome Web Store (Phase 1, item 5). |
| **Google Workspace** as the IdP | Not covered by Passport's docs (they show Okta and Entra), but Google is a standard OIDC provider (`https://accounts.google.com`). | Spike it. Set the Google OAuth consent screen to **Internal** so only your Workspace users can sign in, and keep an email-domain check in the app as defense in depth. |
| Sign-out | Not documented for Passport. | Clear the app session; test whether the Passport session also needs to end. |

---

## Open questions (your call)

1. **Vercel plan**: Passport needs Enterprise. Your Vercel account currently has
   no team. Are you getting an Enterprise team, or should Phases 1–3 go to a
   Pro team first (Hobby is for non-commercial use only)?
2. **Identity provider for Passport**: Google Workspace, or something else (Okta, Entra, Auth0)?
3. **Public Browse page**: OK to make it login-only?
4. **Screenshot privacy**: public (unguessable URLs) or private Blob storage?
5. **Extension distribution**: Chrome Web Store only, or keep self-hosting too?
6. **Database**: move to Neon (recommended), or keep pointing at Railway Postgres for now?

## Suggested order

Phase 1 items 3, 4 and 8 (small, low risk) → item 1 + 2 (Blob) → items 5–7 →
Phase 2 → Phase 3 → Phase 4 once Enterprise is in place.
