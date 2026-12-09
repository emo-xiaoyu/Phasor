FROM node:22-alpine

WORKDIR /app
COPY package.json tsconfig.json ./
COPY src ./src

RUN npm install --omit=dev ws \
  && npm install -D typescript @types/node @types/ws \
  && npx tsc -p tsconfig.json \
  && npm prune --omit=dev

ENV RELAY_HOST=0.0.0.0
ENV RELAY_PORT=8787
EXPOSE 8787

CMD ["node", "dist/cli.js"]
