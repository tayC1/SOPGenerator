// Packs the Chrome extension's actual source files (NOT the whole repo -
// this is a Node/Express backend + a Chrome extension living side by side)
// into a signed CRX3 file, plus the Omaha-format update manifest Chrome
// polls to check for new versions.
//
// Runs identically on a local machine and inside Railway's build
// container - it's pure JS (via the `crx` package), so it never shells out
// to a real Chrome binary.
//
// Signing key resolution (in order):
//   1. EXTENSION_SIGNING_KEY env var (full PEM text) - what Railway uses.
//      Set this in the Railway project's variables, pasting the exact
//      contents of extension-key.pem. Never commit that file.
//   2. ./extension-key.pem on disk - local dev convenience.
// The key must stay the same forever, or the extension ID changes and
// every installed copy breaks (silently stops receiving updates, and the
// sign-in bridge in dashboard.html/background.js - which hardcodes the ID -
// stops working entirely).
//
// Output: dist/codex.crx, dist/updates.xml (both gitignored, regenerated
// fresh on every build).
//
// Optional: EXTENSION_SERVER_URL=https://your.server (what ./pack.sh sets)
// builds a copy pointed at your own server instead of the placeholder
// https://codex.example.com baked into the source, and also writes
// dist/codex-<version>.zip for Chrome's "Load unpacked". The zip's manifest
// carries the signing key's public half, so it gets the same extension ID
// as the .crx. Without it, output is exactly as before.
//
// Usage: node scripts/pack-extension.js

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const archiver = require('archiver');
const ChromeExtension = require('crx');

const ROOT = path.join(__dirname, '..');
const EXTENSION_DIR = path.join(ROOT, 'extension');
const STAGING_DIR = path.join(ROOT, '.extension-build');
const DIST_DIR = path.join(ROOT, 'dist');
const PLACEHOLDER_ORIGIN = 'https://codex.example.com';
let SERVER_ORIGIN = null;
let UPDATE_BASE_URL = process.env.CODEX_BASE_URL || process.env.BASE_URL || PLACEHOLDER_ORIGIN;

// The source uses the bare origin everywhere (fetch base, sign-in links,
// externally_connectable, the content script's trusted-origin list), so
// only scheme://host[:port] is accepted - a path would break those. A bare
// "codex.yourdomain.com" gets https:// assumed, same as link URLs elsewhere.
function toOrigin(raw) {
  let text = String(raw).trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`"${raw}" isn't a valid server address`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('The server address must start with http:// or https://');
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`Use just the site's address (like ${url.origin}), with no path`);
  }
  return url.origin;
}

// Exactly the files manifest.json actually references - not the backend,
// not public/, not node_modules. review.js is dead code (nothing loads it
// since scale.js replaced it) and deliberately left out.
const EXTENSION_ENTRIES = [
  'manifest.json',
  'background.js',
  'content.js',
  'popup.html',
  'popup.js',
  'review.html',
  'scale.js',
  'config.js',
  'Icons',
];

function loadPrivateKey() {
  if (process.env.EXTENSION_SIGNING_KEY) {
    return process.env.EXTENSION_SIGNING_KEY;
  }
  const keyPath = path.join(ROOT, 'extension-key.pem');
  if (fs.existsSync(keyPath)) {
    return fs.readFileSync(keyPath, 'utf8');
  }
  throw new Error(
    'No signing key found. Set EXTENSION_SIGNING_KEY (full PEM text) or place extension-key.pem at the repo root. ' +
    'Do NOT generate a new key - the extension ID must stay stable across updates.'
  );
}

function stageExtensionFiles() {
  fs.rmSync(STAGING_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGING_DIR, { recursive: true });

  for (const entry of EXTENSION_ENTRIES) {
    const src = path.join(EXTENSION_DIR, entry);
    if (!fs.existsSync(src)) {
      throw new Error(`Expected extension file/folder missing: ${entry}`);
    }
    fs.cpSync(src, path.join(STAGING_DIR, entry), { recursive: true });
  }

  if (SERVER_ORIGIN) pointAtServer(STAGING_DIR);
}

// Rewrites every occurrence of the placeholder origin in the staged copy
// (never in extension/ itself, so the committed source stays generic).
function pointAtServer(dir) {
  let replaced = 0;
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    if (fs.statSync(file).isDirectory() || !/\.(js|html|json)$/.test(name)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const count = text.split(PLACEHOLDER_ORIGIN).length - 1;
    if (count === 0) continue;
    fs.writeFileSync(file, text.split(PLACEHOLDER_ORIGIN).join(SERVER_ORIGIN));
    replaced += count;
  }
  if (replaced === 0) throw new Error(`Didn't find ${PLACEHOLDER_ORIGIN} anywhere in the extension source; nothing to point at your server`);
}

// The manifest "key" field is the base64 DER public key. With it, "Load
// unpacked" derives the same ID as the signed .crx instead of a random one,
// so one EXTENSION_IDS entry on the server covers both install methods.
async function writeUnpackedZip(privateKey, version) {
  const manifestPath = path.join(STAGING_DIR, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.key = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

  const zipName = `codex-${version}.zip`;
  const output = fs.createWriteStream(path.join(DIST_DIR, zipName));
  const archive = archiver('zip', { zlib: { level: 9 } });
  const done = new Promise((resolve, reject) => {
    output.on('close', resolve);
    archive.on('error', reject);
  });
  archive.pipe(output);
  archive.directory(STAGING_DIR, 'codex');
  await archive.finalize();
  await done;
  return zipName;
}

async function main() {
  if (process.env.EXTENSION_SERVER_URL) {
    SERVER_ORIGIN = toOrigin(process.env.EXTENSION_SERVER_URL);
    UPDATE_BASE_URL = SERVER_ORIGIN;
  }
  const privateKey = loadPrivateKey();

  stageExtensionFiles();

  const crx = new ChromeExtension({
    privateKey,
    codebase: `${UPDATE_BASE_URL}/extension/codex.crx`,
  });

  await crx.load(STAGING_DIR);
  const crxBuffer = await crx.pack();
  const updateXml = crx.generateUpdateXML();
  const appId = crx.generateAppId();

  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(path.join(DIST_DIR, 'codex.crx'), crxBuffer);
  fs.writeFileSync(path.join(DIST_DIR, 'updates.xml'), updateXml);
  const zipName = SERVER_ORIGIN ? await writeUnpackedZip(privateKey, crx.manifest.version) : null;

  fs.rmSync(STAGING_DIR, { recursive: true, force: true });

  console.log(`Packed extension v${crx.manifest.version} (id: ${appId})`);
  if (SERVER_ORIGIN) console.log(`  server: ${SERVER_ORIGIN}`);
  console.log(`  -> dist/codex.crx (${crxBuffer.length} bytes)`);
  console.log(`  -> dist/updates.xml`);
  if (zipName) console.log(`  -> dist/${zipName}`);
}

main().catch((err) => {
  console.error('Extension packing failed:', err.message);
  process.exitCode = 1;
});
