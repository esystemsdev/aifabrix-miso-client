FROM node:24.22.0-slim@sha256:91acba91b842bec0bf7ea6f5e09c644c7ccad72c4996ed9616d861d1c7cd60d4 AS build
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json platform-baseline.yaml .nvmrc README.md LICENSE CHANGELOG.md ./
COPY .github/ .github/
COPY scripts/ scripts/
COPY src/ src/
COPY server/ server/
RUN pnpm install --frozen-lockfile \
    && pnpm run build \
    && pnpm --dir server install --frozen-lockfile \
    && pnpm --dir server/frontend install --frozen-lockfile \
    && pnpm --dir server run build \
    && CI=true pnpm --dir server install --prod --frozen-lockfile

FROM node:24.22.0-slim@sha256:91acba91b842bec0bf7ea6f5e09c644c7ccad72c4996ed9616d861d1c7cd60d4
ENV NODE_ENV=production PORT=3083
WORKDIR /app
COPY --from=build /workspace/server/package.json ./
COPY --from=build /workspace/server/node_modules ./node_modules
COPY --from=build /workspace/server/dist ./dist
COPY --from=build /workspace/server/public ./public
USER node
EXPOSE 3083
CMD ["node", "dist/src/server.js"]
