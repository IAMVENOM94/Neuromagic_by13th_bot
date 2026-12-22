FROM node:22-bookworm-slim
WORKDIR /app
# Official Gosuslugi CA files, pinned to the verified exact download bytes.
# Do not install them into the system/global Node trust store.
ADD --checksum=sha256:936a43fea6e8e525bcc0f81acd9c3d21b4fc4b9b68acea7906d698005afc6504 --chmod=0444 https://gu-st.ru/content/lending/russian_trusted_root_ca_pem.crt /app/max-root.crt
ADD --checksum=sha256:f0ae589f36774f29ef3648f7984b08d42fcce6f1ffeeb6236d773daeb2744ea6 --chmod=0444 https://gu-st.ru/content/lending/russian_trusted_sub_ca_pem.crt /app/max-sub.crt
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY --chown=node:node wallet.mjs ydb-wallet.mjs ydb-runtime.mjs server.mjs miniapp.html register-webhook.mjs catalog.json ./
USER node
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080
CMD ["node","server.mjs"]
