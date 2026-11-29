# ---------------------------------------------------------------------------
# Frontend Next.js 15 — multi-stage, output `standalone`.
#
# Tahap build butuh ~1,5 GB RAM. Di VPS 1,9 GB ini masih masuk, tapi build
# dijalankan di CI/lokal bila memori menipis (lihat README deploy).
# ---------------------------------------------------------------------------
FROM node:22-alpine AS deps

WORKDIR /app

# `--include=optional` wajib: sharp (dipakai next/image) berada di
# optionalDependencies dan binary-nya dipilih berdasarkan platform.
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --include=optional --no-audit --no-fund


FROM node:22-alpine AS builder

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

# `rewrites()` di next.config.mjs dievaluasi saat BUILD, bukan runtime —
# nilai yang tertanam ke server.js adalah nilai saat build. Karena itu URL
# backend harus datang sebagai build arg; mengubahnya lewat `environment:`
# hanya berpengaruh kalau server membaca env saat request (tidak untuk rewrites).
ARG BACKEND_INTERNAL_URL=http://api:8080
ENV BACKEND_INTERNAL_URL=${BACKEND_INTERNAL_URL}

# Klien browser memakai path relatif supaya tidak bergantung pada host apa pun;
# Caddy dan rewrite Next yang meneruskannya ke container api.
ARG NEXT_PUBLIC_API_URL=/api
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
COPY --from=deps /app/node_modules ./node_modules
COPY frontend/ ./

# `next build` butuh heap lebih dari default 512 MB; 1024 MB cukup dan
# menyisakan ruang di mesin 2 GB.
ENV NODE_OPTIONS=--max-old-space-size=1024
RUN npm run build


FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup -g 1001 -S nodejs \
    && adduser -S nextjs -u 1001

# Aset statis dan public tidak disalin otomatis oleh `standalone`.
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]
