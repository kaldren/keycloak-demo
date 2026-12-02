FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
ENV NODE_ENV=production
USER node
# Which program runs (guide, wiki or api) is chosen by `command:` in compose.yaml.
CMD ["node", "src/guide/server.js"]
