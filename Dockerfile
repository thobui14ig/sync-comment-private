# =======================
# BUILD STAGE
# =======================
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install

COPY . .
RUN npm run build

RUN npm prune --omit=dev

# =======================
# PRODUCTION STAGE
# =======================
FROM node:20-alpine AS production

WORKDIR /app
ENV NODE_ENV=production

RUN apk add --no-cache \
  chromium \
  nss \
  freetype \
  harfbuzz \
  ca-certificates \
  ttf-freefont

ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV FACEBOOK_COOKIE=sb=umHDam_NG98nh1sCHnclqEb0;ps_l=1;ps_n=1;m_pixel_ratio=3;pas=100012345991862%3AnweBKhAnbX%2C61594037636242%3ApqXLofeuXX;wl_cbv=v2%3Bclient_version%3A3389%3Btimestamp%3A1796978296;vpd=v1%3B852x393x3;datr=IJsea5uEcq5zuh6fn3NDbRgh;locale=vi_VN;c_user=100012345991862;oo=v1%7C3%3A1798000426;xs=6%3AYi1UF2Mlrdgz2Q%3A2%3A1798000423%3A-1%3A-1%3A%3AAc22hoCt_hzNdmiUmJ1V1W_ZalK_QiI_B4IOMg1FbQ;presence=C%7B%22t3%22%3A%5B%5D%2C%22utc3%22%3A1798001344740%2C%22v%22%3A1%7D;wd=1440x778;

# Chạy ứng dụng bằng user không phải root
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist

USER node

EXPOSE 4000
CMD ["node", "dist/main.js"]
