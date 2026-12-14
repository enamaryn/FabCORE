FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY . .
RUN npm ci --no-audit --no-fund && npm run build:web && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg \
    && rm -rf /var/lib/apt/lists/* && install -d -o node -g node -m 700 /data
WORKDIR /app
COPY --from=build /app/ ./
ENV NODE_ENV=production FABCORE_DATA=/data FABCORE_HOST=0.0.0.0 FABCORE_PORT=3000
USER node
CMD ["node", "poc/server.mjs"]
