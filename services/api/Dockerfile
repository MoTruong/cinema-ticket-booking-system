FROM node:22.15.0-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY services/api/package.json services/api/package.json
COPY services/payment/package.json services/payment/package.json
COPY services/notification/package.json services/notification/package.json
RUN npm ci --workspace @ctbs/shared --workspace @ctbs/api --include-workspace-root=true --no-audit

COPY tsconfig.base.json ./
COPY packages/shared/tsconfig.json packages/shared/tsconfig.json
COPY packages/shared/src packages/shared/src
COPY packages/shared/openapi.json packages/shared/openapi.json
COPY services/api/tsconfig.json services/api/tsconfig.json
COPY services/api/src services/api/src
RUN npm run build --workspace @ctbs/shared && npm run build --workspace @ctbs/api

FROM node:22.15.0-bookworm-slim AS runtime

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY services/api/package.json services/api/package.json
COPY services/payment/package.json services/payment/package.json
COPY services/notification/package.json services/notification/package.json
RUN npm ci --omit=dev --workspace @ctbs/shared --workspace @ctbs/api --include-workspace-root=true --no-audit \
  && npm cache clean --force

COPY --from=builder /app/packages/shared/dist packages/shared/dist
COPY packages/shared/openapi.json packages/shared/openapi.json
COPY --from=builder /app/services/api/dist services/api/dist
COPY services/api/knexfile.js services/api/knexfile.js
COPY services/api/openapi.yaml services/api/openapi.yaml
COPY services/api/src/db/migrations services/api/src/db/migrations
COPY services/api/src/db/seed-ids.js services/api/src/db/seed-ids.js
COPY services/api/src/db/seeds services/api/src/db/seeds
RUN chown -R node:node /app

USER node
EXPOSE 3000
CMD ["node", "services/api/dist/server.js"]
