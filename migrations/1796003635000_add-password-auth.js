/**
 * Switches sign-in from Google OAuth to email + password.
 *
 * - password_hash: scrypt hash (see lib/passwords.js). NULL means the
 *   account can't sign in yet (invited, or created back when sign-in was
 *   Google-only) until someone generates a set-password link for it.
 * - setup_token_hash / setup_token_expires_at: one-time "set your password"
 *   link used for invites and admin resets. Only a SHA-256 of the token is
 *   stored, so a leaked DB row can't be turned into a working link.
 *
 * google_id is left in place (unused) rather than dropped, so this
 * migration can't destroy anything.
 *
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.up = (pgm) => {
  pgm.addColumn('users', {
    password_hash: { type: 'text' },
    setup_token_hash: { type: 'text' },
    setup_token_expires_at: { type: 'timestamptz' },
  });
  pgm.createIndex('users', 'setup_token_hash', { unique: true, where: 'setup_token_hash IS NOT NULL' });
  // Email is now the login, so make lookups case-insensitive-safe:
  // normalize anything already stored to lowercase.
  pgm.sql('UPDATE users SET email = lower(email) WHERE email <> lower(email)');
};

/**
 * @param pgm {import('node-pg-migrate').MigrationBuilder}
 */
exports.down = (pgm) => {
  pgm.dropIndex('users', 'setup_token_hash');
  pgm.dropColumn('users', ['password_hash', 'setup_token_hash', 'setup_token_expires_at']);
};
