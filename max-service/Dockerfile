FROM node:22-bookworm-slim
WORKDIR /app
COPY --chown=node:node server.mjs miniapp.html ./
USER node
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080
CMD ["node","server.mjs"]
