// Prints a one-time "set your password" link for an account. Use it for:
//   - password resets (there's no email-based "forgot password" flow)
//   - accounts created back when sign-in was Google-only (no password yet)
//   - adding someone without going through Settings > Invite
// If the email has no account yet, one is created (as a member).
// The link expires after 7 days and stops working once it's used.
//
// Usage:
//   node scripts/password-link.js someone@example.com
//   ./setup.sh link someone@example.com     (Docker installs)
//
// Uses BASE_URL for the link (falls back to http://localhost:3000).

const db = require('../db');
const { createSetupLink, SETUP_TOKEN_TTL_DAYS } = require('../auth');

(async () => {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Usage: node scripts/password-link.js someone@example.com');
    process.exit(1);
  }

  let { rows } = await db.query('SELECT id, is_active FROM users WHERE email = $1', [email]);
  if (rows.length === 0) {
    ({ rows } = await db.query('INSERT INTO users (email) VALUES ($1) RETURNING id, is_active', [email]));
    console.log(`Created a new account for ${email}.`);
  } else if (!rows[0].is_active) {
    console.warn(`Note: ${email} is deactivated. They can set a password but won't be able to sign in until reactivated.`);
  }

  const link = await createSetupLink(rows[0].id, process.env.BASE_URL || 'http://localhost:3000');
  console.log(`\nSet-password link for ${email} (valid ${SETUP_TOKEN_TTL_DAYS} days, single use):\n\n  ${link}\n`);
  await db.pool.end();
})().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});
