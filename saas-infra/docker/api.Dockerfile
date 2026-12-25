# API (NestJS). Build từ thư mục gốc repo:  docker build -f saas-infra/docker/api.Dockerfile -t saas-api .
# Cùng ảnh này chạy migration: node dist/src/db/migrate-cli.js (xem saas-infra/deploy/compose.yml).
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY saas-shared/schema/package.json saas-shared/schema/
COPY saas-api/package.json saas-api/
RUN pnpm install --frozen-lockfile --filter api...
COPY saas-shared/schema saas-shared/schema
COPY saas-api saas-api
# @saas/schema để mã nguồn TS cho dev; trong ảnh dịch ra JS rồi trỏ main vào bản dịch.
RUN cd saas-shared/schema && pnpm exec tsc -p tsconfig.build.json \
 && npm pkg set main=dist/index.js types=dist/index.d.ts
RUN cd saas-api && pnpm exec tsc -p tsconfig.build.json \
 && cp -r src/db/migrations dist/src/db/ \
 && cp -r src/templates/images dist/src/templates/
RUN pnpm --filter api deploy --prod --legacy /out

FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
ENV NODE_ENV=production PORT=4100 MEDIA_DIR=/data/media
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/saas-api/dist ./dist
RUN mkdir -p /data/media && chown -R node:node /data
USER node
EXPOSE 4100
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/src/main.js"]
