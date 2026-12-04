# syntax=docker/dockerfile:1.7
# Multi-stage production Dockerfile for apps/web (React 19 Vite SPA)
# Build context: repository root (`docker build -f apps/web/Dockerfile .`)

FROM node:22-alpine AS builder
WORKDIR /workspace/apps/web

COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci

COPY packages/regions /workspace/packages/regions
COPY apps/web /workspace/apps/web
RUN rm -rf /workspace/apps/web/.node_modules_root_backup && npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY --from=builder /workspace/apps/web/dist /usr/share/nginx/html
RUN printf 'server {\n\
    listen 8080;\n\
    server_name _;\n\
    root /usr/share/nginx/html;\n\
    index index.html;\n\
    location /assets/ {\n\
        expires 1y;\n\
        add_header Cache-Control "public, immutable";\n\
    }\n\
    location / {\n\
        try_files $uri $uri/ /index.html;\n\
    }\n\
}\n' > /etc/nginx/conf.d/default.conf

EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
