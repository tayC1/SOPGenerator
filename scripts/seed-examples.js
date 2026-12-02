// Creates one example of each document type, owned by an existing account,
// so a fresh install has something to look at:
//
//   1. A recorded SOP: steps with screenshots and click markers, plus a
//      tip, a warning and a flag (what the browser extension produces).
//   2. A reference document that uses every block in the editor's / menu.
//   3. An SOP imported from a PDF, run through the real importer
//      (lib/pdfImport.js) the same way the "Import a PDF" button does.
//
// They go in an "Examples" department (created if missing), tagged
// "example", and stay private (not on the public browse page). Running it
// again skips any example that already exists. Delete them from the web UI
// when you're done; the department can be deleted once it's empty.
//
// The screenshots and the PDF are drawn with mupdf (already a dependency
// for PDF import), so there are no image files to ship.
//
// Usage: node scripts/seed-examples.js you@example.com
//   Docker: docker compose exec app node scripts/seed-examples.js you@example.com

const db = require('../db');
const { pdfToSteps } = require('../lib/pdfImport');

const DEPARTMENT = 'Examples';
const TAG = 'example';
const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const SITE = BASE_URL.replace(/^https?:\/\//, '');

// ---------------------------------------------------------------------------
// Drawing: each "screen" is a single PDF page built from a raw content
// stream (rectangles + Helvetica text), then rasterized to PNG. Coordinates
// below are top-left based like a screen; PDF's bottom-left origin is
// handled in rect()/text().

const W = 960;
const H = 600;
const C = {
  bg: '#1c1d22', side: '#16171b', panel: '#24252b', field: '#2c2d34', line: '#33343b',
  text: '#ffffff', dim: '#9a9ba3', faint: '#6c6d75', accent: '#4a5fc1', tag: '#8b9cf7',
};

function pdfColor(hex) {
  return [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
}

function pdfString(s) {
  return String(s).replace(/[\\()]/g, (ch) => `\\${ch}`);
}

class Canvas {
  constructor(width = W, height = H) {
    this.width = width;
    this.height = height;
    this.ops = [];
  }
  rect(x, y, w, h, color) {
    this.ops.push(`${pdfColor(color)} rg ${x} ${this.height - y - h} ${w} ${h} re f`);
    return this;
  }
  text(x, y, str, { size = 14, color = C.text, bold = false } = {}) {
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${pdfColor(color)} rg ${x} ${this.height - y - size} Td (${pdfString(str)}) Tj ET`);
    return this;
  }
  stroke(x, y, w, h, color) {
    this.ops.push(`${pdfColor(color)} RG 1 w ${x + 0.5} ${this.height - y - h + 0.5} ${w - 1} ${h - 1} re S`);
    return this;
  }
  get content() {
    return this.ops.join('\n');
  }
}

async function loadMupdf() {
  return import('mupdf');
}

function addFonts(mupdf, doc) {
  return doc.addObject({
    Font: {
      F1: doc.addSimpleFont(new mupdf.Font('Helvetica')),
      F2: doc.addSimpleFont(new mupdf.Font('Helvetica-Bold')),
    },
  });
}

async function renderPng(canvas) {
  const mupdf = await loadMupdf();
  const doc = new mupdf.PDFDocument();
  const page = doc.addPage([0, 0, canvas.width, canvas.height], 0, addFonts(mupdf, doc), canvas.content);
  doc.insertPage(-1, page);
  const pixmap = doc.loadPage(0).toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false, true);
  return Buffer.from(pixmap.asPNG()).toString('base64');
}

// The CODEX app shell: sidebar + page title. `active` highlights a nav item.
function appShell(title, active, owner) {
  const c = new Canvas();
  c.rect(0, 0, W, H, C.bg).rect(0, 0, 210, H, C.side);
  c.rect(22, 24, 26, 26, C.accent).text(58, 30, 'CODEX', { size: 14, bold: true });
  ['Dashboard', 'Saved', 'Get Started'].forEach((item, i) => {
    const y = 90 + i * 36;
    if (item === active) c.rect(12, y - 8, 186, 30, C.panel);
    c.text(26, y, item, { size: 13, color: item === active ? C.text : C.dim });
  });
  c.text(26, 220, 'TEAMS', { size: 10, color: C.faint, bold: true });
  c.text(26, 244, DEPARTMENT, { size: 13, color: C.dim });
  c.rect(12, H - 62, 186, 46, C.panel).rect(22, H - 52, 26, 26, C.accent);
  c.text(29, H - 46, owner.initials, { size: 11, bold: true });
  c.text(58, H - 46, owner.name, { size: 13 });
  c.text(250, 34, title, { size: 26, bold: true });
  return c;
}

function screens(owner) {
  const dashboard = appShell('Dashboard', 'Dashboard', owner);
  dashboard.text(250, 76, 'SOPs and documents you own or that are shared with you.', { size: 13, color: C.dim });
  [0, 1, 2].forEach((i) => {
    const x = 250 + i * 232;
    dashboard.rect(x, 120, 216, 150, C.panel);
    dashboard.rect(x + 16, 140, 120, 12, C.line).rect(x + 16, 164, 180, 8, C.line).rect(x + 16, 180, 150, 8, C.line);
    dashboard.rect(x + 16, 236, 56, 18, C.field).text(x + 24, 239, 'SOP', { size: 10, color: C.tag, bold: true });
  });

  const settings = appShell('Settings', null, owner);
  settings.text(250, 90, 'PROFILE', { size: 11, color: C.faint, bold: true });
  settings.rect(250, 112, 320, 40, C.field).text(264, 125, owner.name, { size: 13, color: C.dim });
  settings.text(250, 186, 'TEAM MEMBERS', { size: 11, color: C.faint, bold: true });
  settings.text(250, 208, 'Invite someone by email. They get a one-time link to set a password.', { size: 13, color: C.dim });
  settings.rect(250, 236, 420, 42, C.field).stroke(250, 236, 420, 42, C.accent);
  settings.text(264, 250, 'jordan@example.com', { size: 14 });
  settings.rect(686, 236, 150, 42, C.accent).text(706, 250, 'Invite someone', { size: 14, bold: true });

  const linkReady = appShell('Settings', null, owner);
  linkReady.text(250, 90, 'TEAM MEMBERS', { size: 11, color: C.faint, bold: true });
  linkReady.rect(250, 112, 586, 120, C.panel);
  linkReady.text(268, 130, 'Invite link for jordan@example.com', { size: 14, bold: true });
  linkReady.text(268, 154, 'Works once, expires in 7 days.', { size: 12, color: C.dim });
  linkReady.rect(268, 180, 450, 36, C.field).text(280, 191, `${SITE}/login?setup=Qm9va3NB...`, { size: 13, color: C.tag });
  linkReady.rect(730, 180, 90, 36, C.accent).text(756, 191, 'Copy', { size: 14, bold: true });

  const setPassword = new Canvas();
  setPassword.rect(0, 0, W, H, C.bg);
  setPassword.rect(300, 70, 30, 30, C.accent).text(342, 77, 'CODEX', { size: 15, bold: true });
  setPassword.text(300, 130, 'Set your password', { size: 24, bold: true });
  [['EMAIL', 'jordan@example.com', C.dim], ['NAME', 'Jordan Rivera', C.text], ['PASSWORD', '************', C.text]].forEach(([label, value, color], i) => {
    const y = 186 + i * 76;
    setPassword.text(300, y, label, { size: 10, color: C.faint, bold: true });
    setPassword.rect(300, y + 18, 360, 40, C.field).text(312, y + 31, value, { size: 14, color });
  });
  setPassword.rect(300, 420, 360, 42, C.accent).text(392, 434, 'Set password and sign in', { size: 14, bold: true });

  return { dashboard, settings, linkReady, setPassword };
}

// A smaller picture for the reference document: one recorded step card.
function stepCardImage() {
  const c = new Canvas(640, 220);
  c.rect(0, 0, 640, 220, C.bg).rect(16, 16, 608, 188, C.panel);
  c.rect(32, 32, 64, 22, C.accent).text(42, 37, 'Step 3', { size: 11, bold: true });
  c.text(108, 36, 'Click Invite someone under Team Members', { size: 14 });
  c.rect(32, 70, 576, 118, C.field).rect(380, 112, 120, 32, C.accent).text(394, 121, 'Invite someone', { size: 11, bold: true });
  c.stroke(374, 106, 132, 44, '#f59e0b').stroke(375, 107, 130, 42, '#f59e0b');
  return c;
}

// ---------------------------------------------------------------------------
// The three examples.

async function recordedSop(owner) {
  const s = screens(owner);
  const step = async (description, canvas, clickX, clickY, pageTitle) => ({
    id: Date.now() + Math.floor(Math.random() * 1e6),
    description,
    screenshot: await renderPng(canvas),
    clickX,
    clickY,
    stepType: 'click',
    pageTitle,
    pageUrl: `${BASE_URL}/settings`,
    timestamp: new Date().toISOString(),
  });
  return {
    title: 'Invite a teammate to CODEX',
    url: `${BASE_URL}/settings`,
    description: 'How to give someone an account: send them a one-time invite link from Settings. (Example SOP, recorded-style with screenshots.)',
    doc_type: 'sop',
    content: null,
    steps: [
      await step('Click your name in the bottom-left corner to open Settings', s.dashboard, 0.11, 0.9, 'Dashboard - CODEX'),
      { type: 'tip', content: 'Anyone can invite people. Invitees join your departments automatically, so they see your team page right away.' },
      await step('Type their email under Team Members, then click Invite someone', s.settings, 0.79, 0.43, 'Settings - CODEX'),
      await step('Click Copy next to the invite link that appears', s.linkReady, 0.81, 0.33, 'Settings - CODEX'),
      { type: 'warning', content: 'The link signs in whoever opens it first, works once, and expires in 7 days. Send it straight to the person, not to a shared channel.' },
      await step('Send them the link. They open it, enter their name and a password, and click Set password and sign in', s.setPassword, 0.5, 0.735, 'Set your password - CODEX'),
      { type: 'flag', content: 'Example flag: use these to mark something a reviewer should double-check before the SOP is trusted.' },
    ],
  };
}

async function referenceDocument() {
  const image = await renderPng(stepCardImage());
  const content = `A short style guide for anything that goes into CODEX. It also doubles as a tour of every block in the editor's / menu.

> ⚠️ **Example:** This document was created by \`scripts/seed-examples.js\` to show what a reference document looks like. Edit it, keep it, or delete it.

## Before you write one

**Before you start:**
- Do the task once yourself, start to finish
- Know who it's for: a new hire, or the person covering while you're out
- Use a test account if the task changes real data

\`You need: an account on ${SITE}\`

## SOP or reference document?

**If the task is a series of clicks in a website or web app:**
- Record it with the CODEX browser extension. You get a screenshot of every step for free.

**Else:**
- Write a reference document like this one: checklists, policies, and "how this works" explanations.

## Writing good steps

**Three rules for a step anyone can follow**
1. Start with the action: "Click **Save**", not "The Save button should be clicked"
2. Name the button or field exactly as it appears on screen
3. One action per step. If you wrote "and then", split it in two

What a recorded step looks like:

![A recorded step with its click marker](data:image/png;base64,${image})

## Keeping them current

Every SOP keeps a full **History** of saved versions, so editing is low-risk. Once a quarter, open your team's page and look for anything that's out of date:

\`\`\`
${SITE}/team/${encodeURIComponent(DEPARTMENT)}
\`\`\`

## Asking for a review

When a new SOP is ready, ask whoever owns the process to read it:

:::email
To: process-owner@example.com
Subject: Can you review "Invite a teammate to CODEX"?

Hi! I wrote up the steps for inviting a teammate. Could you skim it and flag anything that's wrong or missing? It's on the Examples team page in CODEX.
:::

---

Have a suggestion for this guide? Edit it, that's what it's here for.`;

  return {
    title: 'How we write SOPs',
    url: null,
    description: 'Style guide for writing SOPs, and a tour of every block in the document editor. (Example reference document.)',
    doc_type: 'document',
    content,
    steps: [],
  };
}

// Builds a two-page "handbook" PDF, then imports it exactly like the
// "Import a PDF" button does.
async function importedPdfSop() {
  const mupdf = await loadMupdf();
  const doc = new mupdf.PDFDocument();
  const fonts = addFonts(mupdf, doc);
  // One step per page: the importer gives each step the image of the page
  // it came from, so a page per step keeps every screenshot relevant. No
  // header/footer text either, since any text on a page becomes part of
  // that page's step.
  const PW = 612;
  const PH = 340;
  const pages = [
    ['Step 1. Sign in to CODEX with the invite link your manager sent you.', 'Pick a password you don\'t use anywhere else.', 'login'],
    ['Step 2. Install the CODEX browser extension.', 'Your manager can send you the zip file and the install steps.', 'extension'],
    ['Step 3. Read every SOP on your team\'s page.', 'Save the ones you\'ll use every week so they show up under Saved.', 'list'],
    ['Step 4. Shadow a teammate doing one of those tasks.', 'Write down anything the SOP gets wrong or leaves out.', 'people'],
    ['Step 5. Record your first SOP with the extension.', 'Pick something small you did this week, then ask your manager to review it.', 'record'],
  ];

  for (const [heading, detail, picture] of pages) {
    const c = new Canvas(PW, PH);
    c.rect(0, 0, PW, PH, '#ffffff').rect(0, 0, PW, 8, C.accent);
    c.text(48, 40, heading, { size: 14, bold: true, color: '#111111' });
    c.text(48, 66, detail, { size: 11, color: '#555555' });
    // A little browser-window sketch, different per step. Shapes only.
    const x = 48, y = 104, w = 516, h = 200;
    c.rect(x, y, w, h, '#f1f2f6').rect(x, y, w, 22, '#e2e4ec');
    [0, 1, 2].forEach((k) => c.rect(x + 10 + k * 14, y + 7, 8, 8, '#c4c7d4'));
    const ink = '#c9ccd8';
    if (picture === 'login') {
      c.rect(x + 168, y + 48, 180, 18, '#ffffff').stroke(x + 168, y + 48, 180, 18, ink);
      c.rect(x + 168, y + 76, 180, 18, '#ffffff').stroke(x + 168, y + 76, 180, 18, ink);
      c.rect(x + 168, y + 110, 180, 22, C.accent);
    } else if (picture === 'extension') {
      c.rect(x + w - 40, y + 4, 14, 14, C.accent);
      c.rect(x + w - 200, y + 30, 186, 120, '#ffffff').stroke(x + w - 200, y + 30, 186, 120, ink);
      c.rect(x + w - 186, y + 46, 100, 10, ink).rect(x + w - 186, y + 112, 158, 24, C.accent);
    } else if (picture === 'list') {
      [0, 1, 2].forEach((k) => {
        c.rect(x + 24, y + 40 + k * 50, w - 48, 40, '#ffffff').stroke(x + 24, y + 40 + k * 50, w - 48, 40, ink);
        c.rect(x + 36, y + 52 + k * 50, 160, 8, ink).rect(x + 36, y + 64 + k * 50, 260, 6, '#e2e4ec');
        c.rect(x + w - 52, y + 52 + k * 50, 16, 16, k === 0 ? C.accent : '#e2e4ec');
      });
    } else if (picture === 'people') {
      [0, 1].forEach((k) => {
        const px = x + 150 + k * 140;
        c.rect(px + 22, y + 46, 36, 36, k === 0 ? C.accent : '#8b9cf7').rect(px, y + 92, 80, 50, k === 0 ? C.accent : '#8b9cf7');
      });
    } else {
      c.rect(x + 24, y + 40, w - 48, 136, '#ffffff').stroke(x + 24, y + 40, w - 48, 136, ink);
      c.rect(x + 40, y + 56, 22, 22, '#e05252').rect(x + 72, y + 62, 120, 10, ink);
      [0, 1, 2].forEach((k) => c.rect(x + 40, y + 96 + k * 22, 300 - k * 60, 8, '#e2e4ec'));
    }
    doc.insertPage(-1, doc.addPage([0, 0, PW, PH], 0, fonts, c.content));
  }
  doc.setMetaData('info:Title', 'First Week Checklist');
  const pdf = Buffer.from(doc.saveToBuffer('compress').asUint8Array());

  const { title, steps, detected } = await pdfToSteps(pdf, { filename: 'first-week-checklist.pdf' });
  return {
    title: `${title} (imported from PDF)`,
    url: null,
    description: `Onboarding checklist imported from a PDF handbook (${steps.length} steps, split by ${detected === 'headings' ? 'its numbered headings' : 'page'}). (Example PDF import.)`,
    doc_type: 'sop',
    content: null,
    steps,
  };
}

// ---------------------------------------------------------------------------

async function main() {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  if (!email) {
    console.error('Usage: node scripts/seed-examples.js you@example.com');
    process.exitCode = 1;
    return;
  }

  const userResult = await db.query('SELECT id, name, email FROM users WHERE lower(email) = $1', [email]);
  if (userResult.rows.length === 0) {
    throw new Error(`No account for ${email}. Sign up (or create it with scripts/password-link.js) first.`);
  }
  const user = userResult.rows[0];
  const author = user.name || user.email;

  await db.query(
    `INSERT INTO departments (name, description) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`,
    [DEPARTMENT, 'Sample documents created by scripts/seed-examples.js. Delete them (and then this department) when you no longer need them.']
  );

  // Mock screenshots show the owner's own name. Plain ASCII only: the
  // built-in PDF fonts can't draw anything else.
  const displayName = (user.name || user.email.split('@')[0]).replace(/[^\x20-\x7e]/g, '').slice(0, 22) || 'You';
  const initials = displayName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const owner = { name: displayName, initials };

  const builders = [recordedSop, referenceDocument, importedPdfSop];
  for (const build of builders) {
    const sop = await build(owner);
    const existing = await db.query('SELECT id FROM sops WHERE title = $1 AND tag = $2', [sop.title, TAG]);
    if (existing.rows.length > 0) {
      console.log(`- skipped "${sop.title}" (already exists: ${BASE_URL}/sop.html?id=${existing.rows[0].id})`);
      continue;
    }

    const inserted = await db.query(
      `INSERT INTO sops (user_id, title, url, description, steps, author, category, created_date, doc_type, content, tag, is_public)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9, $10, false)
       RETURNING *`,
      [user.id, sop.title, sop.url, sop.description, JSON.stringify(sop.steps), author, DEPARTMENT, sop.doc_type, sop.content, TAG]
    );
    const row = inserted.rows[0];
    // Same first revision the web app writes on create (routes/sops.js),
    // so History isn't empty.
    await db.query(
      `INSERT INTO sop_revisions (sop_id, edited_by, edited_by_name, title, description, steps, content, category, tag, doc_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [row.id, user.id, author, row.title, row.description, JSON.stringify(row.steps ?? []), row.content, row.category, row.tag, row.doc_type]
    );
    console.log(`+ created "${row.title}": ${BASE_URL}/sop.html?id=${row.id}`);
  }

  console.log(`\nAll examples are on ${BASE_URL}/team/${encodeURIComponent(DEPARTMENT)}`);
}

main()
  .catch((err) => {
    console.error('Creating examples failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.pool.end());
