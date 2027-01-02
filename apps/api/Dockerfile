# Ảnh Docker cho apps/api (NestJS) — dùng chung cho service `api` (chạy dài hạn) VÀ service
# `migrate` (chạy một lần lúc khởi tạo: `prisma migrate deploy` + seed) trong
# deploy/on-prem/docker-compose.yml — cả hai chỉ khác `command:`, không tách 2 ảnh.
#
# CỐ Ý không dùng `pnpm deploy --prod` (thử thật lúc viết ảnh này, xem docs/Deploy.md): lệnh đó
# không mang theo `node_modules/.prisma/client` (Prisma Client generate SAU khi cài đặt, ngoài
# phạm vi lockfile mà `pnpm deploy` dựng lại) — thiếu nó thì API crash lúc kết nối DB. Ảnh này
# đơn giản hơn: cài đủ devDependencies + build, không tách stage runtime rút gọn. Đổi lại: ảnh
# nặng hơn vài trăm MB (typescript/vitest/prisma CLI...) — chấp nhận được cho một bản cài một máy
# tại phòng khám, ưu tiên đúng/dễ bảo trì hơn tối ưu dung lượng ở giai đoạn pilot.
FROM node:26-bookworm-slim

# Node 25+ không còn kèm corepack trong ảnh chính thức nên cài pnpm bằng npm — ghim ĐÚNG phiên bản của `packageManager` (docs/DECISIONS.md #253).
RUN npm install -g pnpm@9.15.9
WORKDIR /repo

# `argon2` (S1-04) không có prebuilt binary cho mọi tổ hợp glibc/Node — cần biên dịch native từ
# nguồn (node-gyp: python3/make/g++). `openssl` — Prisma engine cần dò đúng phiên bản libssl lúc
# `prisma generate`/runtime (thiếu thì tự chọn nhầm openssl-1.1.x, cảnh báo lúc build). `chromium`
# (S6-06, ADM-05 — xuất bệnh án PDF) — dùng qua `puppeteer-core` (KHÔNG dùng `puppeteer` đầy đủ tự
# tải Chromium bundled: tránh phụ thuộc mạng lúc `pnpm install`, đúng bài học mạng chậm/treo #097),
# apt tự kéo đủ thư viện runtime cần thiết (libnss3, libatk...) mà không phải liệt kê tay từng gói.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ openssl chromium \
  && rm -rf /var/lib/apt/lists/*

# Cài dependency toàn workspace trước, tách riêng khỏi COPY source — tận dụng cache layer Docker:
# sửa code không làm mất cache `pnpm install` (chỉ mất khi đổi package.json/lockfile).
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
# apps/setup (trình cài đặt, docs/DECISIONS.md #238) là thành viên workspace: pnpm cần package.json của nó để khớp pnpm-lock.yaml (không cài dependency của nó, vì --filter chỉ chọn gói này).
COPY apps/setup/package.json apps/setup/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/shared/package.json packages/shared/package.json
# --filter "@nexamed/api..." — chỉ cài apps/api + dependency của nó (packages/core, packages/
# shared), KHÔNG cài devDependencies riêng của apps/web (vite/rollup/esbuild/tailwindcss...) dù
# tất cả package.json ở trên phải có mặt để khớp pnpm-lock.yaml (khoá 1 lockfile toàn workspace).
RUN pnpm install --frozen-lockfile --filter "@nexamed/api..."

# Chỉ copy source apps/api cần — KHÔNG copy apps/web/src (ảnh này không dùng tới, tránh phình to
# vô ích và tránh phải rebuild lại khi chỉ web đổi).
COPY apps/api apps/api
COPY packages/core packages/core
COPY packages/shared packages/shared

RUN pnpm --filter @nexamed/api run db:generate
# Biên dịch API cần hơn 2 GB heap, vượt mức mặc định của Node trên máy ảo Docker 4 GB (bản dựng 0.12.0-beta.1 đã hết bộ nhớ). Chỉ đặt cho lệnh này, không đặt ENV để API lúc chạy giữ mặc định.
RUN NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter "@nexamed/api..." run build

WORKDIR /repo/apps/api
ENV NODE_ENV=production

# Phiên bản phần mềm (docs/DECISIONS.md #236) — `deploy/on-prem/build-and-export.ps1` truyền `--build-arg` lúc dựng; đặt SAU các bước build để đổi số phiên bản không làm mất cache lớp trên.
# `RELEASED_AT` không truyền ở đây: ngày phát hành lấy từ file ghi chú `release-notes/<phiên bản>.json` đi cùng ảnh.
ARG APP_VERSION=0.0.0-dev
ARG BUILD_ID=dev
ARG RELEASE_CHANNEL=dev
ENV APP_VERSION=$APP_VERSION BUILD_ID=$BUILD_ID RELEASE_CHANNEL=$RELEASE_CHANNEL
LABEL org.opencontainers.image.title="nexamed-api" org.opencontainers.image.version=$APP_VERSION org.opencontainers.image.revision=$BUILD_ID

EXPOSE 3000

# Không cài thêm curl (ảnh slim) — dùng thẳng Node có sẵn để gọi GET /health (S4-05).
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "require('http').get('http://127.0.0.1:3000/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

CMD ["node", "dist/main.js"]