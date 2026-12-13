FROM node:24-bookworm-slim
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/package.json
RUN pnpm install --frozen-lockfile
COPY apps/api/ apps/api/
RUN pnpm --filter @skwelahan-balay/api build
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg poppler-utils && install -d -m 700 -o node /private-media
USER node
WORKDIR /workspace/apps/api
CMD ["node", "dist/server.js"]
