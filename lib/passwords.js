const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

// scrypt is built into Node, so there's no native bcrypt module to compile.
// It's deliberately slow and memory-hard, which is what makes stolen hashes
// expensive to brute-force. The parameters are stored with each hash so they
// can be raised later without breaking existing passwords.
const N = 16384, r = 8, p = 1, KEYLEN = 64;

const MIN_LENGTH = 8;
const MAX_LENGTH = 256; // stops someone making the server hash a megabyte

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < MIN_LENGTH) {
    return `Password must be at least ${MIN_LENGTH} characters.`;
  }
  if (password.length > MAX_LENGTH) return `Password must be under ${MAX_LENGTH} characters.`;
  return null;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, { N, r, p });
  return ['scrypt', N, r, p, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || !stored) return false;
  const [algo, n, rr, pp, saltB64, keyB64] = stored.split('$');
  if (algo !== 'scrypt') return false;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n), r: Number(rr), p: Number(pp),
  });
  // Constant-time compare, so response timing doesn't leak how many
  // leading bytes matched.
  return crypto.timingSafeEqual(actual, expected);
}

// A real hash to check against when the email doesn't exist, so "no such
// user" takes as long as "wrong password" and can't be told apart by timing.
let dummyHashPromise = null;
async function burnTime(password) {
  if (!dummyHashPromise) dummyHashPromise = hashPassword('not-a-real-password');
  await verifyPassword(typeof password === 'string' ? password : '', await dummyHashPromise);
}

// One-time "set your password" links (invites + resets). The raw token only
// ever lives in the link. The DB stores its SHA-256, which is enough because
// the token is already 256 random bits (no slow hash needed).
const SETUP_TOKEN_TTL_DAYS = 7;

function newSetupToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashSetupToken(token) };
}

function hashSetupToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

module.exports = {
  validatePassword,
  hashPassword,
  verifyPassword,
  burnTime,
  newSetupToken,
  hashSetupToken,
  SETUP_TOKEN_TTL_DAYS,
};
