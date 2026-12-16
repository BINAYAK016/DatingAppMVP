FROM node:24.16.0-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
ARG NPM_REGISTRY=https://registry.npmjs.org
RUN npm ci --registry=$NPM_REGISTRY
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24.16.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/schema.sql ./src/schema.sql
COPY --from=build /app/src/migrations ./src/migrations
COPY --from=build /app/src/demo-assets ./src/demo-assets
COPY --from=build /app/src/admin.html ./src/admin.html
COPY --from=build /app/src/admin.js ./src/admin.js
# An EC2 checkout made with umask 077 can supply root-only SQL and assets.
# Keep application files root-owned. Only the media directory needs writes.
RUN mkdir -p /data/media && chown node:node /data/media \
    && chgrp -R node /app/src \
    && find /app/src -type d -exec chmod 0750 {} + \
    && find /app/src -type f -exec chmod 0640 {} +
USER node
# Fail during the image build, before the deployment pauses the running API.
RUN set -eu; test "$(id -u)" -ne 0; test -w /data/media; \
    for file in src/schema.sql src/migrations/*.sql src/admin.html src/admin.js src/demo-assets/*; do \
      test -f "$file" && test -r "$file" && ! test -w "$file" || { echo "Invalid runtime permissions: $file" >&2; exit 1; }; \
    done
EXPOSE 4100
CMD ["node", "dist/main.js"]
