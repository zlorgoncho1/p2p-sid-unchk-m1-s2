FROM node:20-alpine AS build
WORKDIR /app

COPY package.json angular.json tsconfig.json tsconfig.app.json ./
COPY src ./src

RUN npm install
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist/p2p-ui /usr/share/nginx/html
COPY docker-entrypoint.sh /docker-entrypoint.d/40-runtime-config.sh

RUN chmod +x /docker-entrypoint.d/40-runtime-config.sh

EXPOSE 80
