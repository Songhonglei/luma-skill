# 固定版本安装

## 环境预检

在实际运行安装器的主机上执行以下命令，确认当前账号能访问 Docker Engine，且 Docker Compose v2 插件可用。

```sh
docker info --format '{{.OSType}}/{{.Architecture}}'
docker compose version
```

安装器需要通过本机 Unix socket 连接 Docker Engine，同时需要 Python 3 和 OpenSSL。若 Agent 容器内没有可用的本机引擎，请转到已配置 Docker 的主机或虚拟机执行。做 amd64 冷安装验收时，应使用独占的 Linux x86_64 环境和无相关镜像缓存的引擎。

## 下载与校验

在 [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases) 选择一个包含以下文件的版本。

- `luma-skill-hub-<tag>.tar.gz` 包含安装脚本和固定镜像配置。
- `luma-skillhub-cli-<tag>.tgz` 是同一提交构建的 Node.js CLI。
- `SHA256SUMS` 列出两个安装包的校验值。

下载这三个文件后，使用 `sha256sum -c SHA256SUMS`（Linux）或 `shasum -a 256 -c SHA256SUMS`（macOS）校验。

## 本机服务

解包后进入发布目录，运行以下命令。

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --prebuilt
```

安装包中的 `release.json` 记录版本、源提交和 Server、Web 镜像摘要。首次安装需要 Docker 能访问 GHCR（Server、Web 和扫描器）及 Docker Hub（PostgreSQL 和 Redis）。如遇授权端点超时或镜像层拉取中断，先恢复 Docker 到对应镜像源的连通性。已有受控镜像缓存时，可先将匹配配置的镜像准备到同一个 Docker Engine。随后在原目录检查状态和日志，再用原配置续跑。

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --ps
bash docs/skillhub/.vitepress/theme/install-local.sh --logs
bash docs/skillhub/.vitepress/theme/install-local.sh --resume
```

安装器会核对宿主端口映射和 Web API 连通性，再打印访问地址。续跑时若 Web 端口映射缺失，安装器会尝试重建当前项目的 Web 容器一次，继续使用原镜像、配置和数据卷。首登账号在原目录的 `.env.release`。

新制品会将发布版本写入 `SKILLHUB_SERVICE_VERSION`。运营模式 API 的 `release` 读取该配置。验收旧制品时以 `release.json` 和实际镜像摘要为准。

### 受限网络安装

支持 `--offline` 的安装包可以直接使用本机镜像。先在解包目录列出本次部署所需的镜像，包含 Server、Web、扫描器、PostgreSQL 和 Redis：

```sh
docker compose --env-file .env.release.example \
  -f compose.release.yml -f compose.pinned.yml config --images | sort -u
```

有内网仓库时，先将这些镜像同步到仓库并验证目标平台和摘要。Server、Web 与 `storage-permissions` 在 `compose.pinned.yml` 中改成内网引用，其中 Server 和 `storage-permissions` 用同一摘要。扫描器、PostgreSQL 和 Redis 可在同一个覆盖文件中为 `skill-scanner`、`postgres`、`redis` 设置完整的 `image` 引用。同步和预拉取完成后，用 `docker image inspect <清单中的完整引用>` 确认同一个 Docker Engine 能识别每个镜像。

隔离主机可用 `docker image load -i <已校验的镜像归档>` 导入。对于 `@sha256:` 引用，导入后仍须用清单中的完整引用检查。若镜像存储只恢复了 tag，从可信内网仓库按摘要预拉取，或使用能保留该引用的镜像传输方式。

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --prebuilt --offline
# 失败后在同一目录补齐镜像、核对状态并续跑
bash docs/skillhub/.vitepress/theme/install-local.sh --resume --offline
```

离线模式会先列出本机缺失的镜像，全部齐备后才启动，启动时禁止拉取。网络安装仍可直接使用 `--prebuilt`。若 `.env.release` 已生成，用该文件替换上面列表命令中的 `.env.release.example`，继续使用原目录和项目。

## CLI

将文件名中的 `<tag>` 换成选定版本。

```sh
npm install --global ./luma-skillhub-cli-<tag>.tgz
skillhub version
skillhub onboard --registry http://127.0.0.1:18080
```

用 `skillhub install @global/example-skill --version 1.0.0 --dir ./skills` 安装精确版本时，技能目录只包含 ZIP 中的文件。CLI 在本地库存记录版本和文件指纹，可用 `skillhub list --dir ./skills --json` 核对。

## 构建与发布

从已通过检查的 `main` 手动启动 GitHub Actions 的 **Skill Hub fixed release**，填入新版本号。工作流构建同一源代码的 Linux amd64 和 arm64 镜像，匿名核验清单，再验证安装、首次登录和原配置续跑。Release 说明会列出构建记录、源提交和两份镜像引用。

首次建立 GHCR 包时，如果匿名校验因镜像可见性失败，在 GitHub Packages 将 Server 和 Web 包设为公开，再重跑同一工作流。确认 Release 尚未创建时可沿用原版本号。扫描器使用部署依赖中单独固定的版本。
