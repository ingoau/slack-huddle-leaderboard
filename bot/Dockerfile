FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY index.mjs attendance.mjs home.mjs handler.mjs ./

FROM base AS tests
COPY *.test.mjs sample.mjs time.json streak.json ./
RUN node --test && touch /passed

FROM base
COPY --from=tests /passed /passed
ENV DATA_DIR=/data
USER node
CMD ["node","index.mjs"]
