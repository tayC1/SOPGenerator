const passport = require('passport');
const crypto = require('crypto');
const db = require('./db');
const { newSetupToken, SETUP_TOKEN_TTL_DAYS } = require('./lib/passwords');

// Sign-in is email + password (see the /auth/* routes in server.js). Passport
// is still used, but only for its session plumbing: req.logIn() /
// req.user / req.logout(). There's no strategy anymore.

// Columns that must never reach the browser or the extension. /auth/me
// spreads the whole user object into its response, so anything loaded into
// req.user has to go through this first.
const SECRET_COLUMNS = ['password_hash', 'setup_token_hash', 'setup_token_expires_at', 'google_id'];

function withoutSecrets(user) {
  if (!user) return user;
  const clean = { ...user };
  for (const col of SECRET_COLUMNS) delete clean[col];
  return clean;
}

function generateToken() {
  return crypto.randomBytes(16).toString('hex');
}

// Stores a fresh one-time "set your password" token for this user (replacing
// any older one) and returns the link to hand them. Used for invites, for
// accounts that predate passwords, and for admin resets.
async function createSetupLink(userId, baseUrl) {
  const { token, hash } = newSetupToken();
  await db.query(
    `UPDATE users SET setup_token_hash = $1, setup_token_expires_at = now() + ($2 || ' days')::interval
     WHERE id = $3`,
    [hash, String(SETUP_TOKEN_TTL_DAYS), userId]
  );
  return `${String(baseUrl).replace(/\/$/, '')}/login?setup=${token}`;
}

// Signs out every other session for this user (e.g. after a password change
// or reset), so an old session on someone else's machine stops working.
async function endOtherSessions(userId, keepSid = null) {
  await db.query(
    `DELETE FROM session WHERE (sess->'passport'->>'user') = $1 AND ($2::text IS NULL OR sid <> $2)`,
    [String(userId), keepSid]
  );
}

passport.serializeUser((user, done) => done(null, user.id));

passport.deserializeUser(async (id, done) => {
  try {
    const result = await db.query('SELECT * FROM users WHERE id = $1', [id]);
    done(null, withoutSecrets(result.rows[0]) || null);
  } catch (err) {
    done(err);
  }
});

module.exports = passport;
module.exports.withoutSecrets = withoutSecrets;
module.exports.generateToken = generateToken;
module.exports.createSetupLink = createSetupLink;
module.exports.endOtherSessions = endOtherSessions;
module.exports.SETUP_TOKEN_TTL_DAYS = SETUP_TOKEN_TTL_DAYS;
