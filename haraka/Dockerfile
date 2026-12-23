FROM node:22-alpine
# openssl: Haraka's TLS plugin uses it for DH parameters, made once here instead of at every start
RUN apk add --no-cache openssl
RUN npm install -g Haraka@3.5.4
RUN haraka -i /haraka
# Plugin packages load from the Haraka folder, not from the global install
RUN cd /haraka && npm install --omit=dev haraka-plugin-rspamd@2 haraka-plugin-relay@1
COPY config/ /haraka/config/
COPY plugins/ /haraka/plugins/
RUN openssl dhparam -out /haraka/config/dhparams.pem 2048 2>/dev/null
EXPOSE 25
CMD ["haraka", "-c", "/haraka"]
