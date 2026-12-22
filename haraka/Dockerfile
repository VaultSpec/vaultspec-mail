FROM node:22-alpine
RUN npm install -g Haraka@3.5.4
RUN haraka -i /haraka
# Plugin packages load from the Haraka folder, not from the global install
RUN cd /haraka && npm install --omit=dev haraka-plugin-rspamd@2 haraka-plugin-relay@1
COPY config/ /haraka/config/
COPY plugins/ /haraka/plugins/
EXPOSE 25
CMD ["haraka", "-c", "/haraka"]
