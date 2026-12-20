FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY render.mjs server.mjs ./
RUN mkdir -p /data && chown node:node /data
USER node
ENV RENDERER_DATA=/data PORT=8080
EXPOSE 8080
CMD ["node","server.mjs"]
