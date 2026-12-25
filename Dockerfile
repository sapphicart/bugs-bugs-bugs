# Next.js standalone build. Build: docker build -t bugs . ; run: docker run -p 3000:3000 --env-file .env bugs
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# --include=dev: the build needs the dev packages, also when the host sets NODE_ENV=production.
RUN npm ci --include=dev

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_BASE_PATH is fixed at build time; leave it empty when the app has its own host name.
RUN NODE_ENV=production npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# .next/standalone holds server.js, the traced node_modules and db/schema.sql.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
# /healthz also checks the database connection.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1
CMD ["node", "server.js"]
