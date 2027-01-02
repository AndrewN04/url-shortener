FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
USER node
EXPOSE 3000
# The home page, because /health asks the database: a check every 30 seconds would never let it sleep
HEALTHCHECK --start-period=60s CMD wget -qO /dev/null http://127.0.0.1:${PORT:-3000}/
CMD ["sh", "-c", "node scripts/setup.ts && exec node scripts/serve.ts"]
