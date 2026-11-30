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

升级演练从试点实例当前镜像开始，先保存镜像标识、配置和快照。为目标提交构建 Server 和 Web 后，在原试点项目、原配置和数据卷上切换镜像，再运行同一读回用例。若有数据库迁移，需从安装旧版本并产生数据开始演练，按迁移兼容性验证回退。

GitHub Actions 的 `Skill Hub Pilot E2E` 对每个相关提交运行首次安装、业务链路和独立恢复。这轮企业接入范围为本机隔离验收，真实企业 SSO、SMTP 及目标客户端需要在试点环境单独验收。
