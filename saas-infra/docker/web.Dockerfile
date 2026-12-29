# Trang giới thiệu (saas-web): HTML tĩnh do Next xuất, nginx phục vụ. Không cần API.
#   docker build -f saas-infra/docker/web.Dockerfile -t saas-web .
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
RUN corepack enable
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY saas-shared/ui/package.json saas-shared/ui/
COPY saas-web/package.json saas-web/
RUN pnpm install --frozen-lockfile --filter web...
COPY saas-shared/ui saas-shared/ui
COPY saas-web saas-web
# Ngôn ngữ mở thêm ngoài tiếng Việt, ghi cứng vào bản tĩnh. Tắt: --build-arg NEXT_PUBLIC_WEB_LOCALES=vi
ARG NEXT_PUBLIC_WEB_LOCALES=en,zh-CN
ENV NEXT_PUBLIC_WEB_LOCALES=$NEXT_PUBLIC_WEB_LOCALES
RUN pnpm --filter web build

FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
COPY saas-infra/docker/web.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/saas-web/out /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
