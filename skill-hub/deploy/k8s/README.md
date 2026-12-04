# Kubernetes 部署指南

本文档说明如何在 Kubernetes 集群中部署 SkillHub。

## 前置条件

- Kubernetes 集群 (v1.24+)
- kubectl 已配置并连接到集群
- nginx ingress controller 已安装（可选，用于域名访问）
- 默认 StorageClass 已配置（用于 PVC）

## 目录结构

```
deploy/k8s/
├── base/                          # 基础配置（所有场景共用）
│   ├── kustomization.yaml
│   ├── configmap.yaml
│   ├── secret.yaml.example
│   ├── services.yaml
│   ├── backend-deployment.yaml
│   ├── frontend-deployment.yaml
│   ├── scanner-deployment.yaml
│   └── ingress.yaml
│
└── overlays/
    ├── with-infra/                # 完整部署（包含内置数据库）
    │   ├── kustomization.yaml
    │   ├── postgres-statefulset.yaml
    │   └── redis-statefulset.yaml
    │
    └── external/                  # 外部数据库
        └── kustomization.yaml
```

## 快速开始

### 1. 创建命名空间

```bash
kubectl create namespace skillhub
```

### 2. 配置 Secret

```bash
cd deploy/k8s

# 复制示例文件
install -m 600 base/secret.yaml.example base/secret.yaml

# 编辑 base/secret.yaml，替换数据库密码、管理员密码和下载签名密钥
```

**Secret 配置项**：

| 键 | 说明 | 必填 |
|---|---|---|
| spring-datasource-url | PostgreSQL 连接 URL | 是 |
| spring-datasource-username | 数据库用户名 | 是 |
| spring-datasource-password | 数据库密码 | 是 |
| redis-password | Redis 数据节点密码 | 否 |
| redis-sentinel-password | Redis Sentinel 独立密码 | 否 |
| bootstrap-admin-password | 管理员密码 | 是 |
| download-anon-cookie-secret | 匿名下载签名密钥，至少 32 字符的随机值 | 是 |
| github-sync-service-token | 可选 Go 采集服务与 Java 之间的共享服务密钥，启用时至少 32 字符 | 仅启用采集时必填 |
| github-sync-credential-keys | 系统级 GitHub Token 加密密钥环，格式 `v1=<32 字节随机密钥的 Base64>` | 后台配置 Token 时必填 |
| github-sync-active-credential-key-version | 写入新密文时使用的密钥版本，例如 `v1` | 配置加密密钥环时必填 |
| oauth2-github-client-id | GitHub OAuth ID | 否 |
| oauth2-github-client-secret | GitHub OAuth 密钥 | 否 |
| skill-scanner-llm-api-key | LLM API 密钥 | 否 |
| skill-scanner-llm-base-url | 本地/自定义 LLM 服务地址 | 否 |
| skill-scanner-llm-model | Scanner 使用的 LLM 模型名 | 否 |

保留未启用的 OAuth 键为注释，填写 `base/configmap.yaml` 中的 `public-base-url`。自定义集群 DNS 域名时配置 `cluster-domain`。创建 Secret 后按[部署指南](../../docs/skillhub/guide/kubernetes.md)为所选覆盖层设置镜像摘要。

```bash
kubectl apply -n skillhub -f base/secret.yaml
```

### 3. 选择部署方式

**方式一：完整部署（包含 PostgreSQL + Redis）**

适合全新环境。Server 会等内置 PostgreSQL 可连接后再启动。

```bash
kubectl apply -k overlays/with-infra/
```

**方式二：使用外部数据库**

适合已有 PostgreSQL 和 Redis 的环境：

1. 修改 `base/configmap.yaml` 中的 Redis 配置：
```yaml
redis-host: your-redis-host
redis-port: "6379"
```

连接外部 Redis Cluster 时改为配置节点列表。保留 `redis-host`/`redis-port`
不会影响 Cluster 选择：

```yaml
redis-cluster-nodes: "redis-0.example.com:6379,redis-1.example.com:6379,redis-2.example.com:6379"
redis-cluster-max-redirects: "5"
redis-username: "skillhub"
redis-ssl-enabled: "true"
redis-connect-timeout: "5s"
redis-timeout: "3s"
redis-client-name: "skillhub"
```

所有 Cluster 节点通告的地址都必须能从 Server Pod 访问。Redis Cluster 只支持
数据库 `0`。

连接外部 Redis Sentinel 时配置 master、节点和独立 ACL；Sentinel 配置优先于
Cluster 和单机 host/port：

```yaml
redis-username: "skillhub"
redis-sentinel-master: "mymaster"
redis-sentinel-nodes: "sentinel-0.example.com:26379,sentinel-1.example.com:26379,sentinel-2.example.com:26379"
redis-sentinel-username: "sentinel-user"
redis-sentinel-check-list: "true"
```

2. 修改 `base/secret.yaml` 中的数据库和 Redis 凭据：
```yaml
spring-datasource-url: jdbc:postgresql://your-postgres-host:5432/skillhub
redis-password: your-redis-password
redis-sentinel-password: your-sentinel-password
```

3. 部署：
```bash
kubectl apply -k overlays/external/
```

### 4. 验证部署

```bash
# 检查 Pod 状态
kubectl get pods -n skillhub

# 等待所有 Pod 就绪
kubectl wait --for=condition=ready pod --all -n skillhub --timeout=300s
```

### 5. 访问服务

**方式一：端口转发（推荐本地测试）**

```bash
# 前端
kubectl port-forward svc/skillhub-web -n skillhub 8080:80
```

在另一个终端验证 Web API，然后访问 http://localhost:8080。

```bash
curl -fsS --noproxy '*' --max-time 10 -o /dev/null -w 'HTTP %{http_code}\n' \
  http://localhost:8080/api/v1/auth/providers
```

**方式二：Ingress 域名访问**

修改 `base/ingress.yaml` 中的域名：
```yaml
spec:
  rules:
    - host: your-domain.com  # 修改为你的域名
```

```bash
kubectl apply -k overlays/with-infra/  # 或 overlays/external/
```

## 部署架构

### 可选的公开 GitHub 采集服务

`base/github-sync-deployment.yaml` 不在默认 Kustomize 清单中。先在 `skillhub-secret` 配置 `github-sync-service-token`，并更新 Java Pod 使其读取该 Secret；再按实际镜像版本与存储网络配置此 Deployment，然后单独运行：

```bash
kubectl apply -n skillhub -f deploy/k8s/base/github-sync-deployment.yaml
kubectl rollout status -n skillhub deployment/skillhub-github-sync
```

Go Pod 通过 `skillhub-server:8080` 领取任务。S3/MinIO 模式还要把 `SKILLHUB_GITHUB_SYNC_ALLOWED_S3_HOSTS` 设为预签名 PUT 的内部主机及端口；需要 GitHub 出站代理时，在可选 Deployment 中填写 `HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY`，默认空值不启用。代理地址如包含凭证，应改由 Kubernetes Secret 注入，勿写入清单或 ConfigMap。Go 对内部 Java 和暂存对象上传使用直连客户端。工作目录为 768 MiB 内存型 `emptyDir`，并按 512 MiB 单仓库预算和 128 MiB 预留空间配置。完整变量说明见 [Go 服务 README](../../github-sync-go/README.md)。

```
┌─────────────────────────────────────────────────────────────┐
│                        skillhub namespace                    │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │ skillhub-web│  │skillhub-    │  │ skillhub-scanner    │  │
│  │   (前端)    │  │  server     │  │    (扫描器)         │  │
│  │   :80       │  │  (后端)     │  │     :8000           │  │
│  └─────────────┘  │   :8080     │  └─────────────────────┘  │
│                   └──────┬──────┘                            │
│                          │                                   │
│         ┌────────────────┴────────────────┐                  │
│         │         with-infra only          │                 │
│         │  ┌─────────────┐  ┌───────────┐ │                 │
│         │  │  postgres-0 │  │  redis-0  │ │                 │
│         │  │   :5432     │  │   :6379   │ │                 │
│         │  └─────────────┘  └───────────┘ │                 │
│         └─────────────────────────────────┘                 │
│                                                              │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │              PersistentVolumeClaims                      │ │
│  │  - skillhub-storage-pvc (10Gi)                          │ │
│  │  - postgres-data-postgres-0 (10Gi) - with-infra only    │ │
│  │  - redis-data-redis-0 (5Gi) - with-infra only           │ │
│  └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

## 配置说明

### ConfigMap 配置项

| 键 | 默认值 | 说明 |
|---|---|---|
| public-base-url | http://localhost:8080 | 用户实际访问的完整地址 |
| cluster-domain | cluster.local | 集群 DNS 域名 |
| service-version | unknown | 对应发布版本 |
| redis-host | redis | Redis 主机地址 |
| redis-port | 6379 | Redis 端口 |
| redis-cluster-nodes | 未设置 | 外部 Redis Cluster 节点，逗号分隔的 `host:port` |
| redis-cluster-max-redirects | 未设置 | Cluster MOVED/ASK 最大重定向次数 |
| redis-sentinel-master | 未设置 | Sentinel master set 名称 |
| redis-sentinel-nodes | 未设置 | Sentinel 节点，逗号分隔的 `host:port` |
| redis-sentinel-username | 未设置 | Sentinel ACL 用户名 |
| redis-sentinel-check-list | true | 是否校验 Sentinel 返回的节点列表 |
| redis-username | 未设置 | Redis ACL 用户名 |
| redis-ssl-enabled | 未设置 | 是否使用 TLS |
| redis-connect-timeout | 未设置 | Redis 建连超时 |
| redis-timeout | 未设置 | Redis 命令超时 |
| redis-client-name | 未设置 | Redis 客户端名称 |
| storage-base-path | /var/lib/skillhub/storage | 技能存储路径 |
| skillhub-storage-provider | local | 存储类型（local/s3） |
| skill-scanner-enabled | true | 是否启用扫描器 |
| skill-scanner-url | http://skillhub-scanner:8000 | 扫描器地址 |
| skill-scanner-mode | upload | 扫描模式 |
| bootstrap-admin-enabled | true | 是否创建默认管理员 |
| bootstrap-admin-user-id | docker-admin | 管理员用户 ID |
| bootstrap-admin-username | admin | 管理员用户名 |
| bootstrap-admin-display-name | Platform Admin | 管理员显示名称 |
| bootstrap-admin-email | admin@example.com | 管理员邮箱 |
| session-cookie-secure | false | HTTPS 环境设为 true |

### Secret 配置项

| 键 | 说明 | 必填 |
|---|---|---|
| spring-datasource-url | PostgreSQL 连接 URL | 是 |
| spring-datasource-username | 数据库用户名 | 是 |
| spring-datasource-password | 数据库密码 | 是 |
| redis-password | Redis 数据节点密码 | 否 |
| redis-sentinel-password | Redis Sentinel 独立密码 | 否 |
| bootstrap-admin-password | 管理员密码 | 是 |
| oauth2-github-client-id | GitHub OAuth ID | 否 |
| oauth2-github-client-secret | GitHub OAuth 密钥 | 否 |
| skill-scanner-llm-api-key | LLM API 密钥 | 否 |
| skill-scanner-llm-base-url | 本地/自定义 LLM 服务地址 | 否 |
| skill-scanner-llm-model | LLM 模型名称 | 否 |

### 存储配置

**本地存储（默认）**

默认使用本地文件存储，数据保存在 PVC `skillhub-storage-pvc` 中。

**S3/OSS 存储**

生产环境建议使用 S3 兼容的对象存储：

1. 修改 ConfigMap：
```yaml
skillhub-storage-provider: s3
```

2. 在 Secret 中添加：
```yaml
skillhub-storage-s3-access-key: your-access-key
skillhub-storage-s3-secret-key: your-secret-key
```

3. 在 backend-deployment.yaml 中添加环境变量：
```yaml
- name: SKILLHUB_STORAGE_S3_ENDPOINT
  value: https://oss-cn-shanghai.aliyuncs.com
- name: SKILLHUB_STORAGE_S3_BUCKET
  value: skillhub-prod
- name: SKILLHUB_STORAGE_S3_REGION
  value: cn-shanghai
```

### 持久化存储

| PVC | 大小 | 说明 |
|-----|------|------|
| skillhub-storage-pvc | 10Gi | 技能文件存储 |
| postgres-data-postgres-0 | 10Gi | PostgreSQL 数据（with-infra only） |
| redis-data-redis-0 | 5Gi | Redis 数据（with-infra only） |

#### PostgreSQL 数据目录兼容性

`with-infra` 会在启动时检查 PostgreSQL PVC 根目录：如果已存在 `PG_VERSION`，继续使用根目录中的旧集群；否则在 `pgdata/` 子目录初始化新集群，避免新 ext4 卷中的 `lost+found` 阻止 `initdb`。升级现有部署不需要移动数据库文件。

回滚到不包含该检测逻辑的旧清单时，如果集群位于 `pgdata/`，必须保留当前启动命令，或显式设置 `PGDATA=/var/lib/postgresql/data/pgdata`。不要把正在运行的数据库目录手动移动到 PVC 根目录。

## 镜像说明

| 组件 | 镜像 |
|---|---|
| 后端服务 | localhost/luma-skill-hub/skillhub-server:local |
| 前端服务 | localhost/luma-skill-hub/skillhub-web:local |
| 扫描器 | ghcr.io/iflytek/skillhub-scanner:v0.2.28 |
| PostgreSQL | postgres:16-alpine |
| Redis | redis:7-alpine |

应用镜像可预先导入，或按[部署指南](../../docs/skillhub/guide/kubernetes.md)在覆盖层配置可访问的仓库和固定摘要。扫描器使用固定的上游版本。

### 受限网络部署

单节点 K3s 可从 [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases) 下载与节点架构匹配的离线完整包，仅选择 `x86_64` 或 `arm64`。校验后解包，在节点上进入包目录。K3s 本身需已安装并具备相应系统镜像，见 [K3s 离线安装指南](https://docs.k3s.io/installation/airgap)。

```sh
bash load-offline-images.sh k3s
bash deploy/k8s/preflight.sh "$context" --local-images offline-images.json
```

预检会等待节点注册并 Ready，检查默认 StorageClass，并确认本机 K3s 的五个精确镜像引用与所选上下文一致。命令需要 Python 3、可连接目标集群的 kubectl，以及在节点上直接使用 K3s 管理命令的权限（非 root 用户使用 `sudo -n k3s`）。通过后按快速开始配置命名空间、Secret 和访问地址，应用包内的 `deploy/k8s/overlays/preloaded`。包内覆盖层保留镜像的原仓库和部署引用，并限制节点架构。Server 和 Web 按摘要引用，预检按包内记录核对依赖标签的实际摘要。若节点已有同标签的不同摘要，导入会停止并提示冲突。若镜像检查通过但 Pod 仍报 `ErrImageNeverPull`，请核对集群的镜像凭据策略，需在线校验时使用内网仓库部署。

使用内网镜像仓库或现有集群时，可先运行 `bash preflight.sh "$context"` 检查节点和默认 StorageClass。内网仓库可按[部署指南](../../docs/skillhub/guide/kubernetes.md#受限网络部署)替换全部镜像引用。已有 Kubernetes 集群且镜像只从节点缓存读取时，选择 `overlays/preloaded`。在这个覆盖层中配置五个镜像，`images.name` 分别为 `localhost/luma-skill-hub/skillhub-server`、`localhost/luma-skill-hub/skillhub-web`、`ghcr.io/iflytek/skillhub-scanner`、`postgres`、`redis`。同一个 `postgres` 引用同时用于数据库和 Server 的等待容器。配置目标命名空间、Secret、访问地址后，执行 `kubectl kustomize overlays/preloaded/` 核对每个 `image` 与 `imagePullPolicy: Never`，随后执行 `kubectl apply -k overlays/preloaded/`。

在所有可调度节点中预先导入对应架构、可按完整引用读取的镜像。以下例子在已备齐镜像的 K3s 准备节点运行，`images.txt` 每行一个完整引用，共五行。其他架构替换平台及文件名。将清单、镜像包及校验文件一起传到目标节点。

```bash
mapfile -t images < images.txt
sudo k3s ctr images export --platform linux/amd64 luma-runtime-amd64.tar "${images[@]}"
sha256sum luma-runtime-amd64.tar > luma-runtime-amd64.tar.sha256
```

在目标节点校验并导入。最后一行应没有输出，任何列出的引用都需要在该节点补齐。

```bash
sha256sum -c luma-runtime-amd64.tar.sha256 && \
  sudo k3s ctr images import --platform linux/amd64 luma-runtime-amd64.tar
sudo k3s ctr images ls -q > available-images.txt
comm -23 <(sort -u images.txt) <(sort -u available-images.txt)
```

遇到 `ErrImageNeverPull`，用 `kubectl describe pod` 确认具体节点和引用，补齐后等待 Pod 重试。K3s 系统镜像和存储插件需先准备好。参见 [K3s 镜像导入](https://docs.k3s.io/add-ons/import-images)。

## 备份与恢复

`snapshot.sh` 用于 `with-infra` 或其 `preloaded` 覆盖层的内置 PostgreSQL 和本地技能文件。它将数据库和本地 PVC 文件写到操作者侧的同一目录，附 SHA-256、源命名空间和镜像引用。保管时将快照视为私有数据。部署覆盖层和 Secret 通过原有私密渠道单独备份，Redis 会话不随快照恢复。外部数据库或对象存储按其原有备份机制执行。

从 `deploy/k8s` 运行以下命令。用 `kubectl config get-contexts` 确认目标集群，再填写 `context`、源 `source_ns`、恢复 `target_ns` 和一个尚未存在的快照目录 `snapshot_dir`。命令需要读取命名空间、Deployment、ConfigMap 和 Pod，能创建、等待、进入和清理快照 Pod，并能进入 `postgres-0`。

### 1. 备份

在维护窗口暂停外部写入和自动调整副本的控制器，先处理在途审核和扫描。`backup-managed` 会将 GitHub Sync（如已部署）与 Server 缩到零，等 Pod 退出后备份，再恢复原副本数。备份或检查失败也会尝试恢复副本数。需要自行控制停写时，保持写入方已停止后使用原有的 `backup` 命令。

```bash
bash snapshot.sh backup-managed "$context" "$source_ns" "$snapshot_dir"
bash snapshot.sh verify "$snapshot_dir"
```

只有校验通过的快照可用于恢复。失败后核对源端工作负载，选择新快照目录重试。确认源端恢复后再启用外部任务。

### 2. 恢复到新命名空间

1. 使用新的命名空间和空 PVC。复制源端覆盖层并设置新命名空间。在恢复覆盖层加上下面的 `replicas`，让 Server 在首次应用资源时保持停止。在目标 ConfigMap 设置 `bootstrap-admin-enabled: "false"` 和新的 `public-base-url`，保持 Server、PostgreSQL 镜像引用与快照一致。

   ```yaml
   replicas:
     - name: skillhub-server
       count: 0
   ```

2. 创建目标命名空间和私有 Secret，确保数据库连接指向目标数据库。应用恢复覆盖层，保留 Server 为零副本。暂缓 Ingress 切流和外部定时任务。
3. 运行恢复命令。脚本检查快照、PVC、空库和空技能目录，导入后将目标 Server 启到一个副本，并通过本机临时端口转发检查 Web API。成功后将覆盖层副本数同步为计划值。若数据库已恢复但文件解包失败，保留故障环境用于排查并换空目标重试。若数据已导入、仅启动或 Web 探测失败，修复现有目标后运行 `bash snapshot.sh probe "$context" "$target_ns"`。需要分开控制导入和启动时仍可使用原有的 `restore`。

   ```bash
   bash snapshot.sh restore-start "$context" "$target_ns" "$snapshot_dir"
   ```

4. 用原账号重新登录，核对原权限、审核记录和历史 ZIP 的 SHA-256。用测试账号发布一个新版本，走完扫描、审核和下载再切流。需要升级时，先完成同版恢复验证，再安排数据库迁移。

## 默认管理员

首次启动时，如果 `bootstrap-admin-enabled` 为 `true`，系统会自动创建管理员账户：

- 用户名：`admin`
- 密码：在 `secret.yaml` 的 `bootstrap-admin-password` 中配置

**安全建议**：首次登录后，请立即修改默认密码。

## 常见问题

### Pod 一直 Pending

```bash
# 检查 PVC 是否绑定
kubectl get pvc -n skillhub

# 检查节点资源
kubectl describe node <node-name>
```

### 镜像拉取失败

使用受控的 Docker 认证文件创建拉取凭据。认证文件应包含仓库的 `auths`，供节点直接使用。在需要拉取私有镜像的 Deployment 或 StatefulSet 的 `spec.template.spec.imagePullSecrets` 中引用 `skillhub-registry`。

```bash
kubectl -n skillhub create secret generic skillhub-registry \
  --type=kubernetes.io/dockerconfigjson \
  --from-file=.dockerconfigjson="$registry_config_file"
```

### 数据库连接失败

```bash
# 检查 PostgreSQL 是否就绪
kubectl logs postgres-0 -n skillhub

# 确认 Secret 已创建，避免输出其内容
kubectl get secret skillhub-secret -n skillhub
```

### 查看日志

```bash
# 后端日志
kubectl logs -l app.kubernetes.io/name=skillhub-server -n skillhub -f

# 前端日志
kubectl logs -l app.kubernetes.io/name=skillhub-web -n skillhub -f

# 扫描器日志
kubectl logs -l app.kubernetes.io/name=skillhub-scanner -n skillhub -f
```

## 清理

```bash
# 删除所有资源
kubectl delete -k overlays/with-infra/  # 或 overlays/external/

# 删除命名空间
kubectl delete namespace skillhub
```
