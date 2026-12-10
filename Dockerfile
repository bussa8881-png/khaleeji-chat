# خليجِي — خادم دردشة مجهولة بين غريبين حقيقيين
FROM node:20-slim

WORKDIR /app

# انسخ ملف الحزمة أولًا للاستفادة من cache
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev || npm install --omit=dev

# انسخ بقية الملفات
COPY . .

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["node", "server.js"]
