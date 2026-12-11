# GeoLeads with Chromium included: no browser setup needed.
#   docker run --rm -v "$PWD:/data" ghcr.io/gitnaseem745/geoleads "cafes in Pune" -l 20
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-liberation fonts-noto-core fonts-noto-cjk ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV GEOLEADS_CHROME_PATH=/usr/bin/chromium \
    NO_UPDATE_NOTIFIER=1

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
COPY lists ./lists
RUN npm run build && npm prune --omit=dev && npm cache clean --force
ENV NODE_ENV=production

WORKDIR /data
RUN chown node:node /data
USER node

LABEL org.opencontainers.image.title="GeoLeads" \
      org.opencontainers.image.description="Free Google Maps scraper: business leads to Excel, CSV or JSON" \
      org.opencontainers.image.source="https://github.com/Gitnaseem745/geoleads-cli" \
      org.opencontainers.image.licenses="MIT"

ENTRYPOINT ["node", "/app/dist/index.js"]
CMD ["--help"]
