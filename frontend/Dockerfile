# Stage 1: Shared base with dependency manifests
FROM node:22-alpine AS base
WORKDIR /app
COPY package*.json ./

# Stage 2: Local development (Vite HMR server)
FROM base AS development
RUN npm install
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev"]

# Stage 3: Build static production bundle
FROM base AS builder
RUN npm ci
COPY . .
RUN npm run build

# Stage 4: Lean production static server
FROM nginx:1.27-alpine AS production
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
