# syntax=docker/dockerfile:1
# Renderer: Chromium from the official Playwright image, whose browsers and system fonts match the
# playwright-core major this image is pinned to. The brand fonts and HTML templates come in as the
# named build context `brand` (the repo's marketing/brand/ folder), so this image never sees the rest of the repo.
# The render step loads its job's workflow version, so `workflows` comes in the same way.
#   (from platform/) docker build -f back/renderer.Dockerfile --build-context brand=../marketing/brand --build-context workflows=workflows back
# (docker-compose.yml and deploy/ do the same.) Keep the tag in step with playwright-core in back/package.json.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM mcr.microsoft.com/playwright:v1.65.2-noble
ENV NODE_ENV=production
# The templates reference ../fonts, so templates/ and fonts/ stay siblings under /app/brand (BRAND_DIR).
WORKDIR /app/back
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=brand templates /app/brand/templates
COPY --from=brand fonts /app/brand/fonts
COPY --from=workflows . /app/workflows
ENV WORKFLOWS_DIR=/app/workflows
ENV BRAND_DIR=/app/brand
USER pwuser
CMD ["node", "dist/renderer.js"]
