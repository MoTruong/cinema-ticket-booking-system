FROM node:22.15.0-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY services/api/package.json services/api/package.json
COPY services/payment/package.json services/payment/package.json
COPY services/notification/package.json services/notification/package.json
RUN npm ci --workspace @ctbs/notification --include-workspace-root=true --no-audit

COPY tsconfig.base.json ./
COPY services/notification/tsconfig.json services/notification/tsconfig.json
COPY services/notification/src services/notification/src
RUN npm run build --workspace @ctbs/notification

FROM node:22.15.0-bookworm-slim AS runtime

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY services/api/package.json services/api/package.json
COPY services/payment/package.json services/payment/package.json
COPY services/notification/package.json services/notification/package.json
RUN npm ci --omit=dev --workspace @ctbs/notification --include-workspace-root=true --no-audit \
  && npm cache clean --force

COPY --from=builder /app/services/notification/dist services/notification/dist
COPY services/notification/knexfile.js services/notification/knexfile.js
COPY services/notification/openapi.yaml services/notification/openapi.yaml
COPY services/notification/src/db/migrations services/notification/src/db/migrations
COPY services/notification/src/db/seeds services/notification/src/db/seeds
RUN chown -R node:node /app

USER node
EXPOSE 3002
CMD ["node", "services/notification/dist/server.js"]
