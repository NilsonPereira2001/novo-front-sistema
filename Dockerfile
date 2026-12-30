# Eixo Gestão — front-end. A mesma imagem serve qualquer empresa: o endereço da API vai em
# config.json, gerado na subida do contêiner a partir de API_URL; nome, logo e termos vêm do back.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npx ng build --configuration production

FROM nginx:1.27-alpine
COPY --from=build /app/dist/novo-front-sistema/browser /usr/share/nginx/html
COPY docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY docker/40-config-json.sh /docker-entrypoint.d/40-config-json.sh
RUN chmod +x /docker-entrypoint.d/40-config-json.sh
# API_URL: endereço da API visto pelo navegador. "/backend" = este nginx repassa para API_UPSTREAM (sem CORS).
ENV API_URL=/backend \
    API_UPSTREAM=http://api:8081
EXPOSE 80
