FROM node:22-alpine
WORKDIR /app
COPY backend/package*.json ./backend/
RUN npm --prefix backend install --omit=dev
COPY backend ./backend
COPY prisma ./prisma
COPY data ./data
EXPOSE 5000
CMD ["npm", "--prefix", "backend", "start"]
