FROM node:22-bookworm-slim
WORKDIR /app
COPY --chown=node:node payments ./payments
COPY --chown=node:node storefront ./storefront
COPY --chown=node:node tgcloud/lib ./tgcloud/lib
RUN mkdir -p /data && chown node:node /data
USER node
ENV STAGING_DB=/data/staging.sqlite
EXPOSE 8787
CMD ["node","storefront/staging.mjs"]
