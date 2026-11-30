# Luma Skill Hub 本机试点验收

以下命令在 `skill-hub` 目录运行。需要 Docker Compose v2、Python 3、Node、pnpm 和 Playwright Chromium。请为每轮验收使用新的 Compose 项目名和端口。示例用独立测试账号和数据卷。

## 首次安装与业务验收

```sh
pilot_dir=$(mktemp -d)
pilot_commit=$(git rev-parse HEAD)
export LUMA_SKILL_HUB_SERVER_IMAGE="luma-pilot-server:$pilot_commit"
export LUMA_SKILL_HUB_WEB_IMAGE="luma-pilot-web:$pilot_commit"
export SKILLHUB_SERVICE_VERSION="$pilot_commit"
python3 scripts/pilot-env.py "$pilot_dir/source.env"
python3 scripts/pilot-env.py "$pilot_dir/restore.env" --port 38180
scripts/pilot-compose.sh luma-pilot-source "$pilot_dir/source.env" build server web
scripts/pilot-compose.sh luma-pilot-source "$pilot_dir/source.env" up -d --no-build --wait

pnpm -C web install --frozen-lockfile
pnpm -C web exec playwright install chromium
export PLAYWRIGHT_PILOT_ENV_FILE="$pilot_dir/source.env"
export PLAYWRIGHT_PILOT_INVENTORY="$pilot_dir/inventory.json"
PLAYWRIGHT_BASE_URL=http://127.0.0.1:38080 \
  pnpm -C web exec playwright test -c playwright.pilot.config.ts --grep "publishes, scans"
```

Server 和 Web 按 Git 提交标记，测试配置将 Scanner 固定为 `v0.2.28`。测试通过同一个代理注册八个隔离账号，试点 Compose 单独调整注册频率上限。测试提交两版技能，等待真实扫描结果并审核，验证历史 ZIP 的内容和成员权限。页面默认显示前五条评价，点「查看更多」后载入第六条。全局发布及撤回均经过审核，撤回后团队版继续可下载。测试清单含一次性测试账号，请保存在私有目录。

## 备份、恢复与升级

先等待本轮发布和审核完成。停掉写入服务后，把 PostgreSQL 备份和技能文件保存到同一批次。自托管试点使用本地文件卷。用外部数据库或对象存储时，按该环境的维护窗口和存储方案备份。

```sh
scripts/pilot-compose.sh luma-pilot-source "$pilot_dir/source.env" stop web server
scripts/pilot-snapshot.sh backup luma-pilot-source "$pilot_dir/source.env" "$pilot_dir/snapshot"
scripts/pilot-compose.sh luma-pilot-source "$pilot_dir/source.env" up -d --no-build --wait

scripts/pilot-compose.sh luma-pilot-restore "$pilot_dir/restore.env" up -d --no-build --wait postgres
scripts/pilot-snapshot.sh restore luma-pilot-restore "$pilot_dir/restore.env" "$pilot_dir/snapshot"
scripts/pilot-compose.sh luma-pilot-restore "$pilot_dir/restore.env" up -d --no-build --wait

PLAYWRIGHT_BASE_URL=http://127.0.0.1:38180 PLAYWRIGHT_PILOT_VERIFY_ONLY=1 \
  pnpm -C web exec playwright test -c playwright.pilot.config.ts --grep "reads back restored"
```

恢复脚本校验快照，并要求独立项目、空数据库和空文件卷。读回用恢复前的账号验证两个版本的 ZIP 校验值、审核审计记录、六条评价和非成员拒绝访问。配置文件单独保存，恢复会话时需重新登录。

## 跨数据库版本恢复

CI 使用当前镜像中真实的 V125 和 V126 迁移，先通过 `PILOT_FLYWAY_TARGET=125` 在空库启动，并用发布和审核流程产生数据。备份后，将快照导入独立项目并人为制造 V126 的表冲突，确认应用无法完成迁移，事务回滚且没有写入 V126 记录。另起项目从快照恢复 V125，读回业务数据，再升到 V126 并重新读回。演练中的旧版本指 V125 数据库结构。

```sh
# 使用上述方式生成一份 V125 快照。下面的故障项目必须是新项目。
python3 scripts/pilot-env.py "$pilot_dir/migration-fault.env" --port 38280
scripts/pilot-migration.sh luma-pilot-migration-fault "$pilot_dir/migration-fault.env" "$pilot_dir/snapshot"
```

将快照按上一节恢复至第三个项目。该项目先用 `PILOT_FLYWAY_TARGET=125` 启动和读回，再用 `PILOT_FLYWAY_TARGET=126` 启动和读回。发布新版本时，应另外核对旧版镜像与真实旧配置、实际数据库迁移、存储介质和回退窗口。

## 发布失败回归

GitHub Actions 的 `Skill Hub Pilot E2E` 对每个相关提交运行首次安装、业务链路和独立恢复。发布失败用例覆盖缺少 `SKILL.md` 后更换 ZIP、收到拒绝意见后修改并重新提交，以及临时中断真实扫描器后重试原版本。短扫描超时只用于隔离环境的故障用例。

## 企业 SSO 验收

OIDC 用独立客户端，按[部署手册](09-deployment.md#8-oidc-登录配置)注入服务端配置，并在身份提供方登记本实例的 `/login/oauth2/code/{registrationId}` 回调。每个提供方使用独立的 registration ID。

| 场景 | 需要保留的证据 |
| --- | --- |
| 合法 OIDC 回调 | 登录入口、回调和已认证会话读回。用同一提供方和 `sub` 重复登录，核对映射到同一账号。 |
| 无效回调 | 使用测试身份源验证无效 state、nonce、issuer、audience、过期令牌和回调重放均被拒绝。核对无账户或会话副作用。 |
| 域名与撤权 | 用允许和拒绝的测试身份核对按环境配置的准入规则。停用一个测试账号，复核既有会话和重新登录的结果。 |

隔离身份源使用临时签名密钥、合成邮箱和测试账号。真实企业 SSO、SMTP 和目标客户端在已授权的试点环境单独验收。
