FROM node:22.15.0-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY services/api/package.json services/api/package.json
COPY services/payment/package.json services/payment/package.json
COPY services/notification/package.json services/notification/package.json
RUN npm ci --workspace @ctbs/payment --include-workspace-root=true --no-audit

COPY tsconfig.base.json ./
COPY packages/shared/tsconfig.json packages/shared/tsconfig.json
COPY packages/shared/src packages/shared/src
COPY services/payment/tsconfig.json services/payment/tsconfig.json
COPY services/payment/knexfile.js services/payment/knexfile.js
COPY services/payment/src services/payment/src
RUN npm run build --workspace @ctbs/shared && npm run build --workspace @ctbs/payment && chown -R node:node /app

USER node
EXPOSE 3001
CMD ["node", "services/payment/dist/server.js"]
