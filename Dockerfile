FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/
COPY assets/ /usr/share/nginx/html/assets/

EXPOSE 5010

HEALTHCHECK --interval=30s --timeout=3s CMD wget -q --spider http://localhost:5010/ || exit 1
