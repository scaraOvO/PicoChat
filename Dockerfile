FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY Assets.xcassets/Badges Assets.xcassets/Badges
COPY web web
COPY public public
ARG PICO_COMMIT
RUN npm run build && npm prune --omit=dev
FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/public public
COPY server.mjs metrics.mjs features.mjs preview.mjs notify.mjs social.mjs .
USER node
HEALTHCHECK --interval=5s --timeout=4s --retries=24 CMD node -e "fetch('http://127.0.0.1:8787/health').then(r=>process.exit(+!r.ok))"
CMD ["node","server.mjs"]
