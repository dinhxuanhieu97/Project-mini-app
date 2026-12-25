# Portal (Next.js, output standalone). Build từ thư mục gốc repo:  docker build -f saas-infra/docker/portal.Dockerfile -t saas-portal .
# Cấu hình lúc chạy (không cần build lại): API_URL, PUBLIC_API_URL, RUNTIME_URL.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY saas-shared/schema/package.json saas-shared/schema/
COPY saas-shared/blocks/package.json saas-shared/blocks/
COPY saas-shared/ui/package.json saas-shared/ui/
COPY saas-portal/package.json saas-portal/
RUN pnpm install --frozen-lockfile --filter portal...
COPY saas-shared/schema saas-shared/schema
COPY saas-shared/blocks saas-shared/blocks
COPY saas-shared/ui saas-shared/ui
COPY saas-portal saas-portal
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter portal build

FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
ENV NODE_ENV=production PORT=3200 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /repo/saas-portal/.next/standalone ./
COPY --from=build --chown=node:node /repo/saas-portal/.next/static ./saas-portal/.next/static
USER node
EXPOSE 3200
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/login').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "saas-portal/server.js"]
