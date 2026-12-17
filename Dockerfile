# Official Playwright image (Node 20 + Chromium dependencies lengkap & stabil)
FROM mcr.microsoft.com/playwright:v1.49.0-noble

ENV NODE_ENV=production
ENV TZ=Asia/Jakarta
ENV PLAYWRIGHT_HEADLESS=true

WORKDIR /app

# Install timezone data agar Asia/Jakarta konsisten di level OS
RUN apt-get update && apt-get install -y --no-install-recommends tzdata python3 make g++ \
  && ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone \
  && rm -rf /var/lib/apt/lists/*

# Copy package manifests terlebih dahulu untuk Docker layer caching
COPY package.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

# Install dependencies backend & frontend
RUN npm --prefix backend install && npm --prefix frontend install

# Copy source code
COPY backend ./backend
COPY frontend ./frontend

# Build frontend (Vite) & backend (TypeScript)
RUN npm --prefix frontend run build && npm --prefix backend run build

# Hapus devDependencies agar image lebih ramping
RUN npm --prefix backend prune --omit=dev

# Siapkan direktori volume persisten (SQLite DB + screenshots)
RUN mkdir -p /app/data/screenshots

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "backend/dist/index.js"]
