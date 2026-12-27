# Admin (Next.js, output standalone). Build từ thư mục gốc repo:  docker build -f saas-infra/docker/admin.Dockerfile -t saas-admin .
# Cấu hình lúc chạy (không cần build lại): API_URL, PORTAL_URL.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY saas-shared/schema/package.json saas-shared/schema/
COPY saas-admin/package.json saas-admin/
RUN pnpm install --frozen-lockfile --filter admin...
COPY saas-shared/schema saas-shared/schema
COPY saas-admin saas-admin
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter admin build

FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
ENV NODE_ENV=production PORT=3400 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /repo/saas-admin/.next/standalone ./
COPY --from=build --chown=node:node /repo/saas-admin/.next/static ./saas-admin/.next/static
USER node
EXPOSE 3400
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/login').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "saas-admin/server.js"]
