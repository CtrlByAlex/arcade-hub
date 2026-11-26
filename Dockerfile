# Game Hub: landing page, mini games and shared live leaderboards in one small container.
# No npm packages needed (uses Node's built-in http and SQLite).
ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    GAMES_DIR=/app/games

WORKDIR /app
COPY server.js ./
COPY lib/ ./lib/
COPY public/ ./public/
# games are baked in as a default; docker-compose.yml mounts ./games over them
COPY games/ ./games/

# data directory owned by the unprivileged "node" user of the official image
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
