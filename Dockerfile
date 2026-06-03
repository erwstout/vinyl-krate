# syntax=docker/dockerfile:1

# ---------- build ----------
FROM node:22-alpine AS build
WORKDIR /app

# Install all workspace deps (frontend + backend) using the lockfile.
COPY package.json package-lock.json* ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm install

# Build frontend then backend.
COPY tsconfig.base.json ./
COPY backend backend
COPY frontend frontend
RUN npm run build --workspace frontend \
 && npm run build --workspace backend

# ---------- runtime ----------
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Production-only deps for the backend.
COPY package.json package-lock.json* ./
COPY backend/package.json backend/
RUN npm install --omit=dev --workspace backend && npm cache clean --force

# Compiled backend + bundled frontend (served as static files by the backend).
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/backend/src/db/migrations ./backend/dist/db/migrations
COPY --from=build /app/frontend/dist ./backend/public

EXPOSE 8080
VOLUME ["/data"]
CMD ["node", "backend/dist/index.js"]
