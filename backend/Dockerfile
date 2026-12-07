# Stage 1: Shared base with dependency manifests
FROM node:22-alpine AS base
WORKDIR /app
COPY package*.json ./

# Stage 2: Local development (hot-reload + devDependencies)
FROM base AS development
RUN npm install
COPY . .
EXPOSE 4000
CMD ["npm", "run", "dev"]

# Stage 3: Compile TypeScript -> JavaScript
FROM base AS builder
RUN npm ci
COPY . .
RUN npm run build

# Stage 4: Lean production runtime (non-root user, no TS compiler)
FROM node:22-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/migrations ./migrations
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
