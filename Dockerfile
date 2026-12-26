# Single service: Express API + built React SPA, SQLite on a mounted volume (/data).
FROM node:24-slim
WORKDIR /app

COPY backend/package.json backend/package-lock.json backend/
RUN npm --prefix backend ci --omit=dev

COPY frontend/package.json frontend/package-lock.json frontend/
RUN npm --prefix frontend ci

COPY . .
RUN npm --prefix frontend run build && rm -rf frontend/node_modules

ENV NODE_ENV=production \
    SERVE_FRONTEND=true \
    DATABASE_URL=file:/data/dellivery.db \
    PORT=8080
EXPOSE 8080
CMD ["node", "backend/src/server.js"]
