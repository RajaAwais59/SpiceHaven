# SpiceHaven production image
#   docker build -t spicehaven .
#   docker run -d -p 3000:3000 -v spicehaven-data:/data --env-file .env spicehaven
ARG NODE_IMAGE=node:22-alpine

# ---- 1. install production dependencies only ----
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---- 2. small runtime image ----
FROM ${NODE_IMAGE}
LABEL org.opencontainers.image.title="SpiceHaven" \
      org.opencontainers.image.description="Online ordering website and staff dashboard for a UK takeaway" \
      org.opencontainers.image.authors="Hafiz Awais Nadeem <awaisnad2@gmail.com>"
ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data
WORKDIR /app
# App files belong to root and are read-only for the app user; only /data is writable.
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY public ./public
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/server.js"]
