# 实时生成后端（CloudBase 云托管）。只打包 server/：零依赖的 Node 服务，提供 /api/livegen、/api/generate 等接口。
# 部署方法见 docs/实时生成部署说明.md。密钥和凭证一律在云托管控制台的环境变量里配置，不要写进镜像。
FROM node:24-slim
WORKDIR /app

# 知乎命令行工具：构建时从知乎官方地址下载 Linux amd64 版（单个静态可执行文件）并核对 SHA-256，对不上就构建失败。
# 升级版本时同时改下面两行。凭证 ZHIHU_ACCESS_SECRET 在云托管环境变量里设，不进镜像。
ARG ZHIHU_CLI_URL=https://developer-cdn.zhihu.com/zhihu-cli/releases/stable/cli/0.7.0/zhihu-cli-0.7.0-linux-amd64.tar.gz
ARG ZHIHU_CLI_SHA256=969e433d42cd6c6132628da417a335d6590f54703932621911532893b18bbcaa
ADD ${ZHIHU_CLI_URL} /tmp/zhihu-cli.tar.gz
RUN echo "${ZHIHU_CLI_SHA256}  /tmp/zhihu-cli.tar.gz" | sha256sum -c - \
 && mkdir -p /opt/zhihu-cli \
 && tar -xzf /tmp/zhihu-cli.tar.gz -C /opt/zhihu-cli zhihu-cli \
 && chmod 755 /opt/zhihu-cli/zhihu-cli \
 && rm /tmp/zhihu-cli.tar.gz

# HTTPS 根证书：node 的 slim 镜像里没有系统根证书。Node 自带一份所以不受影响，但知乎命令行工具是独立程序，
# 用的是系统那份，没有就连不上知乎（表现为 NETWORK_ERROR）。这里把 Node 自带的根证书导出成系统的证书文件，
# 构建时不需要联网。SSL_CERT_FILE 明确告诉命令行工具用这个文件。
RUN mkdir -p /etc/ssl/certs \
 && node -e "require('fs').writeFileSync('/etc/ssl/certs/ca-certificates.crt', require('tls').rootCertificates.join('\n') + '\n')" \
 && test -s /etc/ssl/certs/ca-certificates.crt
ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt

COPY server ./server
ENV HOST=0.0.0.0 \
    PORT=80 \
    LIVEGEN_MODE=live \
    LIVEGEN_DATA_DIR=/tmp/livegen \
    ZHIHU_CLI=/opt/zhihu-cli/zhihu-cli
EXPOSE 80
CMD ["node", "server/index.mjs"]
