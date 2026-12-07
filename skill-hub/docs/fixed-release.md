# 固定版本安装

**简体中文** · [English](fixed-release-en.md)

## 环境预检

在实际运行安装器的主机上执行以下命令，确认当前账号能访问 Docker Engine，且 Docker Compose v2 插件可用。

```sh
docker info --format '{{.OSType}}/{{.Architecture}}'
docker compose version
```

安装器需要通过本机 Unix socket 连接 Docker Engine，同时需要 Python 3 和 OpenSSL。若 Agent 容器内没有可用的本机引擎，请转到已配置 Docker 的主机或虚拟机执行。做 amd64 冷安装验收时，应使用独占的 Linux x86_64 环境和无相关镜像缓存的引擎。

## 下载与校验

在 [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases) 选定版本。安装包只选一种。

| 文件 | 用途 |
| --- | --- |
| `luma-skill-hub-<tag>.tar.gz` | 轻量安装包，含安装脚本和清单。部署时拉取镜像 |
| `luma-skill-hub-<tag>-offline-x86_64.tar.gz` | Linux x86_64 离线完整包，Docker 平台为 `linux/amd64` |
| `luma-skill-hub-<tag>-offline-arm64.tar.gz` | Linux ARM64 离线完整包，Docker 平台为 `linux/arm64` |
| `luma-skillhub-cli-<tag>.tgz` | 可选的同批 Node.js CLI |

下载所选安装包和 `SHA256SUMS`，解包前用 `sha256sum --ignore-missing -c SHA256SUMS`（Linux）或 `shasum -a 256 --ignore-missing -c SHA256SUMS`（macOS），确认所选文件显示 `OK`。旧版 Release 按其资产清单选包。

## 本机服务

解包后进入发布目录，运行以下命令。

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --prebuilt
```

安装包中的 `release.json` 记录版本、源提交和 Server、Web 镜像摘要。轻量包首次安装会先检查四个回环端口，再从 GHCR（Server、Web 和扫描器）及 Docker Hub（PostgreSQL 和 Redis）补齐镜像。镜像拉取默认连续 300 秒无新进展即停止，报告受影响的镜像和服务。慢速网络可临时设置 `LUMA_PULL_IDLE_TIMEOUT=600`。处理端口占用或恢复仓库连通性后，在原目录用原配置续跑。若改了 Web 端口，同时更新 `SKILLHUB_PUBLIC_BASE_URL`。

```sh
bash docs/skillhub/.vitepress/theme/install-local.sh --ps
bash docs/skillhub/.vitepress/theme/install-local.sh --logs
bash docs/skillhub/.vitepress/theme/install-local.sh --resume
```

安装器会核对宿主端口映射和 Web API 连通性，再打印访问地址。续跑时若 Web 端口映射缺失，安装器会尝试重建当前项目的 Web 容器一次，继续使用原镜像、配置和数据卷。首登账号在原目录的 `.env.release`。

新制品会将发布版本写入 `SKILLHUB_SERVICE_VERSION`。运营模式 API 的 `release` 读取该配置。验收旧制品时以 `release.json` 和实际镜像摘要为准。

### 受限网络安装

按服务器架构选择离线完整包。包内含 Server、Web、扫描器、PostgreSQL、Redis 及同版本安装清单。Docker Engine 与 Compose 需要事先安装。校验并解包后进入目录运行：

```sh
bash load-offline-images.sh docker
bash docs/skillhub/.vitepress/theme/install-local.sh --prebuilt --offline
# 中断后在原目录续跑
bash docs/skillhub/.vitepress/theme/install-local.sh --resume --offline
```

导入命令先核对 Docker Engine 的架构，再加载镜像并核对镜像身份。离线安装会按镜像汇总缺项和受影响的服务，全部齐备后才启动。K3s 导入同一个完整包，步骤见 [Kubernetes 受限网络部署](https://songhonglei.github.io/luma-skill/skill-hub/guide/kubernetes.html#受限网络部署)。

#### 使用内网仓库或已有缓存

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

从已通过检查的 `main` 手动启动 GitHub Actions 的 **Skill Hub fixed release**，填入新版本号。工作流构建同一源代码的 Linux amd64 和 arm64 镜像，匿名核验清单，按平台选择并校验每个镜像摘要，分别构建两个离线包。发布前检查两个包的镜像身份，并运行 x86_64 离线启动及轻量包首次登录和续跑。Release 说明列出构建记录、源提交、镜像引用和下载体积。

首次建立 GHCR 包时，如果匿名校验因镜像可见性失败，在 GitHub Packages 将 Server 和 Web 包设为公开，再重跑同一工作流。确认 Release 尚未创建时可沿用原版本号。扫描器使用部署依赖中单独固定的版本。
