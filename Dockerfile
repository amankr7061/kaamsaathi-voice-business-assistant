FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install backend dependencies
COPY backend/package*.json ./backend/
RUN npm --prefix backend install --omit=dev

# Install frontend dependencies and build static bundle
COPY frontend/package*.json ./frontend/
RUN npm --prefix frontend install

COPY backend ./backend
COPY frontend ./frontend
RUN npm --prefix frontend run build

# Persist SQLite data inside /app/data
RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=4050
ENV DB_PATH=/app/data/kaamsaathi.db
ENV CORS_ORIGIN=*

EXPOSE 4050

CMD ["node", "backend/src/server.js"]
