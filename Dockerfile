# Multi-stage production Dockerfile for Lokesh Motors
FROM node:22-alpine AS builder

WORKDIR /app

# Copy root and client package definitions
COPY package*.json ./
COPY tsconfig.server.json ./
COPY client/package*.json ./client/

# Install root dependencies
RUN npm install

# Install client dependencies
RUN npm --prefix client install

# Copy source code
COPY server/ ./server/
COPY client/ ./client/

# Build server and client
RUN npm run build

# Production runtime stage
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Install production-only server dependencies
COPY package*.json ./
RUN npm install --omit=dev

# Copy compiled artifacts from builder stage
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/client/dist ./client/dist

# Create persistent data directory
RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

EXPOSE 3000

VOLUME ["/app/data"]

CMD ["node", "dist-server/index.js"]
