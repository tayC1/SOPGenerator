# CODEX web app + API. Pair with docker-compose.yml, which adds Postgres.
FROM node:24-bookworm-slim

WORKDIR /app

# Install deps first so code-only changes don't re-run npm ci.
# --include=dev keeps node-pg-migrate (a devDependency), which
# scripts/init-db.js needs at startup to run migrations.
COPY package.json package-lock.json ./
RUN npm ci --include=dev && npm cache clean --force

COPY . .

ENV NODE_ENV=production \
    PORT=3000
EXPOSE 3000

# The app never writes to disk, so it can run unprivileged.
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/auth/me').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Bring the database schema up to date, then start the server.
CMD ["sh", "-c", "node scripts/init-db.js && exec node server.js"]
