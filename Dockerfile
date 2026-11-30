# Multi-stage production Dockerfile for Lokesh Motors
FROM node:22-alpine AS builder

WORKDIR /app

# Copy root package files
COPY package*.json ./
COPY tsconfig.json ./

# Copy client and server configs
COPY client/package*.json ./client/
COPY server/ ./server/
COPY client/ ./client/

# Install dependencies and build
RUN npm install
RUN npm run build

# Production runtime stage
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Copy built server and client assets
COPY package*.json ./
RUN npm install --omit=dev

COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/client/dist ./client/dist

# Create persistent data directory
RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

EXPOSE 3000

VOLUME ["/app/data"]

CMD ["node", "dist-server/index.js"]
