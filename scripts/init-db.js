// Gets a database to the point where `node-pg-migrate up` can take over,
// then runs it. The Docker image runs this on every start; it's safe to
// re-run, and on an already-migrated database it only applies new
// migrations.
//
// Why this is needed: you can't build a fresh database from migrations/
// alone, because the first migration ALTERs a `users` table that only
// schema.sql creates. You also can't run schema.sql followed by every
// migration, because schema.sql is a snapshot that already includes what
// the first three migrations add (users.role, users.is_active /
// deactivated_at, sops.doc_type / content). Migration 1 would then fail
// trying to add `role` again and drop an `is_admin` column that was never
// created.
//
// So, on a database with no migration history yet:
//   1. apply schema.sql if the tables don't exist,
//   2. add the two CHECK constraints those three migrations would have added,
//   3. mark those three migrations as already run (--fake),
// and then always run `node-pg-migrate up` for everything after that.
//
// Usage: DATABASE_URL=... node scripts/init-db.js

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const db = require('../db');

const ROOT = path.join(__dirname, '..');
// How many migrations (oldest first) schema.sql already covers.
const MIGRATIONS_COVERED_BY_SCHEMA = 3;

async function bootstrap() {
  const { rows } = await db.query(
    "SELECT to_regclass('public.users') AS users, to_regclass('public.pgmigrations') AS pgmigrations"
  );
  const hasTables = Boolean(rows[0].users);
  const hasHistory = Boolean(rows[0].pgmigrations);

  if (hasHistory) return { fakeSnapshot: false };

  if (!hasTables) {
    console.log('[init-db] empty database, applying schema.sql');
    await db.query(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  }

  console.log('[init-db] adding constraints from the migrations schema.sql already covers');
  await db.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_role_check') THEN
        ALTER TABLE users ADD CONSTRAINT users_role_check
          CHECK (role IN ('member', 'department_admin', 'super_admin'));
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sops_doc_type_check') THEN
        ALTER TABLE sops ADD CONSTRAINT sops_doc_type_check
          CHECK (doc_type IN ('sop', 'document'));
      END IF;
    END $$;
  `);
  return { fakeSnapshot: true };
}

function migrate(args) {
  execFileSync(path.join(ROOT, 'node_modules', '.bin', 'node-pg-migrate'), args, {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
  });
}

(async () => {
  let fakeSnapshot;
  try {
    ({ fakeSnapshot } = await bootstrap());
  } finally {
    await db.pool.end();
  }

  if (fakeSnapshot) {
    console.log(`[init-db] marking the first ${MIGRATIONS_COVERED_BY_SCHEMA} migrations as already applied`);
    migrate(['up', String(MIGRATIONS_COVERED_BY_SCHEMA), '--fake']);
  }
  migrate(['up']);
  console.log('[init-db] database is up to date');
})().catch((err) => {
  console.error('[init-db] failed:', err.message);
  process.exit(1);
});
