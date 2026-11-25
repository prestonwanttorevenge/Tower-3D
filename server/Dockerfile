FROM node:22-slim

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev || npm install

COPY tsconfig.json ./
COPY src ./src
RUN npx tsc

ENV PORT=8080
ENV USE_FIRESTORE=true
EXPOSE 8080

CMD ["node", "dist/index.js"]
