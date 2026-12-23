FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# One image for the API (default command) and the worker (docker-compose overrides the command with
# `node dist/worker.js`). The HEALTHCHECK is for the API; the worker service turns it off.
FROM node:22-alpine
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=$APP_VERSION
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
# Migrations run at API start (src/db/migrations.ts reads /app/drizzle).
COPY drizzle ./drizzle
# Workflow versions live at the repo root; built with --build-context workflows=workflows.
COPY --from=workflows . ./workflows
ENV WORKFLOWS_DIR=/app/workflows
# Task catalogue for the public API; built with --build-context catalogue=front/src/checklist.
COPY --from=catalogue sections.json ./catalogue/sections.json
ENV CATALOGUE_FILE=/app/catalogue/sections.json
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1
CMD ["node", "dist/server.js"]
