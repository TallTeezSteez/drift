FROM node:22-alpine
WORKDIR /app
COPY package.json relay.cjs ./
RUN npm install --omit=dev --no-audit --no-fund && mkdir /data && chown node /data
ENV PORT=1234 DATA_DIR=/data
VOLUME /data
EXPOSE 1234
USER node
CMD ["node", "relay.cjs"]
