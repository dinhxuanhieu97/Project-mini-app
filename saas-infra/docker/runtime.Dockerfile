# Runtime Mini App bản web (xem trước trong Portal, thử trên trình duyệt). Trong Zalo, runtime được deploy qua zmp (T4).
# Địa chỉ API được ghi vào bản build:  docker build -f saas-infra/docker/runtime.Dockerfile --build-arg VITE_API_URL=https://api.example.vn -t saas-runtime .
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY saas-shared/schema/package.json saas-shared/schema/
COPY saas-shared/blocks/package.json saas-shared/blocks/
COPY saas-apps/package.json saas-apps/
RUN pnpm install --frozen-lockfile --filter runtime...
COPY saas-shared/schema saas-shared/schema
COPY saas-shared/blocks saas-shared/blocks
COPY saas-apps saas-apps
ARG VITE_API_URL
RUN test -n "$VITE_API_URL" || (echo "Thiếu --build-arg VITE_API_URL" && exit 1)
ENV VITE_API_URL=$VITE_API_URL
RUN pnpm --filter runtime build

FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
COPY saas-infra/docker/runtime.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/saas-apps/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
