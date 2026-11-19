# Single app image (server + built admin/overlay). PostgreSQL runs separately (e.g. a Dokploy database service).
FROM node:22-alpine AS build
RUN npm install -g pnpm@12.3.4
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/core/package.json packages/core/
COPY games/package.json games/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build
# Production node_modules for the server only (workspace packages are already bundled into dist).
RUN pnpm --filter @canli/server deploy --prod --legacy /out

FROM node:22-alpine
RUN apk add --no-cache tzdata
ENV NODE_ENV=production \
    TZ=Europe/Istanbul \
    PORT=3000
WORKDIR /app/apps/server
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./package.json
COPY --from=build /app/apps/server/dist ./dist
COPY --from=build /app/apps/server/drizzle ./drizzle
COPY --from=build /app/apps/web/dist /app/apps/web/dist
RUN mkdir -p cache logs && chown -R node:node /app
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/readyz" >/dev/null || exit 1
CMD ["node", "dist/index.js"]
