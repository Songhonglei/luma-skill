<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useData, withBase } from 'vitepress'
import installScript from './install-local.sh?raw'
import agentPromptZh from './install-agent.zh.txt?raw'
import agentPromptEn from './install-agent.en.txt?raw'

const { lang } = useData()
const english = computed(() => lang.value === 'en')
const guide = computed(() => english.value ? '/en/guide/' : '/guide/')

const deliverySources = [
  { title: 'GitHub Actions', mark: 'github-invertocat.svg', url: 'https://github.com/Songhonglei/luma-skill/actions/workflows/skill-hub-checks.yml?query=branch%3Amain' },
  { title: 'PyPI', mark: 'python.svg', url: 'https://pypi.org/project/luma-skill-hub-client/' },
  { title: 'GitHub Releases', mark: 'github-invertocat.svg', url: 'https://github.com/Songhonglei/luma-skill/releases' },
  { title: 'OIDC / OAuth', mark: 'sign-in.svg', anchor: '#identity-integrations' },
  { title: 'Apache-2.0', mark: 'license.svg', url: 'https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/LICENSE' },
]
const evidencePage = computed(() => withBase(guide.value + 'delivery-evidence.html'))

const screenshots = [
  { file: 'luma-home.png', width: 1440, height: 860 },
  { file: 'skill-discovery-search.png', width: 1440, height: 650 },
  { file: 'luma-publish.png', width: 1440, height: 1333, englishHeight: 1353 },
  { file: 'luma-skill-review.png', width: 1440, height: 550, englishHeight: 680 },
  { file: 'luma-version-diff.png', width: 1440, height: 550, englishHeight: 600 },
  { file: 'luma-console.png', width: 1440, height: 900 },
  { file: 'luma-space-management.png', width: 1440, height: 900 },
  { file: 'luma-platform-admin.png', width: 1440, height: 900 },
  { file: 'luma-operating-modes.png', width: 1440, height: 900 },
]

const copy = computed(() => english.value ? {
  title: 'A powerful, self-hosted enterprise skill registry with flexible controls',
  intro: 'Find, publish, and review agent skills in one self-hosted hub. Install the exact version your work depends on.',
  deploy: 'Install locally',
  start: 'Install your first skill',
  gallery: 'Product screenshots',
  carousel: 'carousel',
  slide: 'slide',
  previous: 'Previous screenshot',
  next: 'Next screenshot',
  deliveryTitle: 'Delivery and verification',
  deliveryLink: 'Independent test record',
  deliveryDetails: [
    'Builds, tests and recovery checks',
    'Python client distribution',
    'Pinned releases, offline setup and checksums',
    'Enterprise SSO and GitHub sign-in',
    'Application source license',
  ],
  slides: [
    { title: 'Library', description: 'See popular downloads and recent releases.' },
    { title: 'Search', description: 'Search skills and narrow results by tag.' },
    { title: 'Publish', description: 'Upload a package, set visibility, and submit it.' },
    { title: 'Review', description: 'See pending releases in the review queue.' },
    { title: 'Version diff', description: 'See which lines were added or removed in each file.' },
    { title: 'Console', description: 'Manage your published skills, suites, and applications.' },
    { title: 'Spaces', description: 'Create team spaces and see your role in each one.' },
    { title: 'Admin', description: 'Manage sign-in, user access, and platform policies.' },
    { title: 'Modes', description: 'Set the review and access rules for your team.' },
  ],
  featuresTitle: 'Core features',
  features: [
    { title: 'Find the right skill', description: 'Filter by keyword or tag. With semantic search enabled, describe the task in your own words.', label: 'Browse skills', path: 'skill-discovery' },
    { title: 'Write and publish skills', description: 'Edit drafts, compare revisions and validate files online, or upload an existing package.', label: 'Publish a skill', path: 'skill-publish' },
    { title: 'Keep reviews moving', description: 'See overdue reviews, missing reviewers and scan issues in one admin view.', label: 'See reviews and alerts', path: 'review' },
    { title: 'Keep track of changes', description: 'Read the file diff and install a specific version when consistency matters.', label: 'Work with versions', path: 'cli', anchor: '#install' },
    { title: 'Give each team its own space', description: 'Set who can see a skill and who can approve it. Choose from three operating modes.', label: 'Compare operating modes', path: 'operating-modes' },
    { title: 'Install your toolkit together', description: 'Bundle the skills your team uses together so colleagues can install them as a suite.', label: 'Explore suites', path: 'skill-suites' },
    { title: 'Install into your usual tools', description: 'Save your instance address with the CLI, then install into Codex, Claude Code, or another supported agent.', label: 'Connect your agent', path: 'cli' },
    { title: 'Host it on your infrastructure', description: 'Deploy with Docker Compose or Kubernetes, preload images and restore your registry from a snapshot.', label: 'See deployment options', path: 'deployment' },
  ],
  installTitle: 'Install and connect',
  install: {
    docker: {
      title: 'Docker',
      intro: 'Paste into Bash or Zsh with Git, OpenSSL, Python 3, and Docker Compose v2. The script builds from source and binds to loopback.',
      detail: 'Open the URL printed at the end, normally http://127.0.0.1:18080. The generated administrator credentials are in .env.release.',
      link: 'Deployment guide',
      path: 'deployment',
      copy: 'Copy install script',
    },
    agent: {
      title: 'For an agent',
      intro: 'Send these instructions to your agent to set up a local Luma instance or connect to an existing one and install a skill.',
      detail: 'If you already have an instance, provide its address and the skill name.',
      link: 'CLI guide',
      path: 'cli',
      copy: 'Copy for agent',
    },
  },
  copying: 'Copying…',
  copied: 'Copied',
  copyFailed: 'Select the script and copy it manually.',
  source: 'Source and license',
} : {
  title: '功能强大、管控灵活的企业自托管技能库',
  intro: '在自托管的技能库里搜索、发布和审核 Agent 技能，并按指定版本安装。',
  deploy: '本机安装',
  start: '安装首个技能',
  gallery: '产品截图',
  carousel: '轮播',
  slide: '截图',
  previous: '上一张截图',
  next: '下一张截图',
  deliveryTitle: '交付与验证',
  deliveryLink: '独立验收记录',
  deliveryDetails: [
    '构建、测试与恢复演练',
    'Python 客户端发行包',
    '固定版本、离线安装与校验',
    '企业与 GitHub 登录',
    '应用源码许可',
  ],
  slides: [
    { title: '技能库', description: '浏览热门下载和最新发布。' },
    { title: '搜索技能', description: '用关键词和标签找到合适的技能。' },
    { title: '发布技能', description: '从上传技能包、填写发布信息到提交。' },
    { title: '技能审核', description: '在审核中心查看待审的发布申请。' },
    { title: '版本对比', description: '逐文件核对新增和删除的行。' },
    { title: '控制台', description: '管理自己发布的技能、套件和提交的申请。' },
    { title: '空间管理', description: '创建团队空间，查看自己在各空间的角色。' },
    { title: '平台管理', description: '集中管理登录、账号准入和站点配置。' },
    { title: '运营模式', description: '按团队需要设置审核和访问规则。' },
  ],
  featuresTitle: '核心功能',
  features: [
    { title: '好用的技能，搜得到', description: '用关键词和标签筛选。启用语义搜索后，也能直接描述要做的事。', label: '浏览技能', path: 'skill-discovery' },
    { title: '在线创作与发布', description: '在线写草稿、对比修订和校验文件，也可以直接上传技能包。', label: '发布技能', path: 'skill-publish' },
    { title: '审核进度清楚可查', description: '提交人可查进度，管理员集中查看超时待审、无人可审和扫描异常。', label: '查看审核与告警', path: 'review' },
    { title: '每次更新都有据可查', description: '逐文件看增删变化，需要稳定环境时就锁定版本安装。', label: '按版本安装', path: 'cli', anchor: '#install' },
    { title: '团队有自己的空间', description: '成员和技能按空间管理，发布审核可按需选用敏捷、普通或高级模式。', label: '查看三档规则', path: 'operating-modes' },
    { title: '常用技能，成套装', description: '把同一项工作要用的技能放进套件，团队成员可以一起安装。', label: '了解套件', path: 'skill-suites' },
    { title: '沿用熟悉的工具', description: 'CLI 只需保存一次实例地址，就能把技能装进 Codex、Claude Code 等工具。', label: '接入 Agent', path: 'cli' },
    { title: '部署在自己的环境', description: '用 Docker Compose 或 Kubernetes 自托管。可预加载镜像，按快照恢复技能库。', label: '查看部署方式', path: 'deployment' },
  ],
  installTitle: '安装与接入',
  install: {
    docker: {
      title: 'Docker 安装',
      intro: '在装有 Git、OpenSSL、Python 3 和 Docker Compose v2 的 Bash 或 Zsh 中粘贴。脚本从源码构建，端口仅绑定本机。',
      detail: '启动后打开终端打印的地址，默认为 http://127.0.0.1:18080。管理员账号和密码在 .env.release 中。',
      link: '部署指南',
      path: 'deployment',
      copy: '复制安装脚本',
    },
    agent: {
      title: '给 Agent',
      intro: '把右侧内容发给 Agent，由它部署本机 Luma，或接入已有实例并安装技能。',
      detail: '已有实例时，提供实例地址和想安装的技能名称。',
      link: 'CLI 使用指南',
      path: 'cli',
      copy: '复制给 Agent',
    },
  },
  copying: '复制中…',
  copied: '已复制',
  copyFailed: '请选中脚本手动复制。',
  source: '源码与许可证',
})

const slides = computed(() => screenshots.map((image, index) => ({ ...image, ...copy.value.slides[index]! })))
const track = ref<HTMLElement>()
const active = ref(0)
const announcement = ref('')
let target: number | undefined
let scrollTimer: ReturnType<typeof setTimeout> | undefined

function slideLabel(index: number) {
  return `${index + 1} / ${slides.value.length} · ${slides.value[index]!.title}`
}

function settleSlide() {
  const element = track.value
  if (!element?.clientWidth) return
  target = undefined
  const index = Math.min(slides.value.length - 1, Math.max(0, Math.round(element.scrollLeft / element.clientWidth)))
  if (active.value === index) return
  active.value = index
  announcement.value = slideLabel(index)
}

function queueSlideUpdate() {
  clearTimeout(scrollTimer)
  scrollTimer = setTimeout(settleSlide, 140)
}

function showSlide(index: number, wrap = false) {
  const element = track.value
  const slide = element?.children.item(index)
  if (!element || !(slide instanceof HTMLElement)) return
  target = index
  element.scrollTo({ left: slide.offsetLeft, behavior: wrap ? 'instant' : 'auto' })
  queueSlideUpdate()
}

function moveSlide(offset: number) {
  const index = (target ?? active.value) + offset
  const count = slides.value.length
  showSlide((index + count) % count, index < 0 || index >= count)
}

const installModes = ['docker', 'agent'] as const
type InstallMode = typeof installModes[number]
const installMode = ref<InstallMode>('docker')
const installText = computed(() => ({
  docker: installScript.trim(),
  agent: (english.value ? agentPromptEn : agentPromptZh).trim(),
}))
const copyStatus = ref('')
const copyInProgress = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | undefined
let copyAttempt = 0

function resetCopyStatus() {
  clearTimeout(copyTimer)
  copyStatus.value = ''
  return ++copyAttempt
}

function selectInstallMode(mode: InstallMode) {
  if (installMode.value === mode) return
  installMode.value = mode
  resetCopyStatus()
}

function navigateInstallTabs(event: KeyboardEvent) {
  const index = installModes.indexOf(installMode.value)
  const destinations: Partial<Record<string, InstallMode>> = {
    ArrowLeft: installModes[(index + installModes.length - 1) % installModes.length],
    ArrowRight: installModes[(index + 1) % installModes.length],
    Home: installModes[0],
    End: installModes[installModes.length - 1],
  }
  const next = destinations[event.key]
  if (!next) return
  event.preventDefault()
  selectInstallMode(next)
  document.getElementById(`hub-install-tab-${next}`)?.focus()
}

async function copyInstallText() {
  if (copyInProgress.value) return
  const attempt = resetCopyStatus()
  copyInProgress.value = true
  let message: string
  try {
    await navigator.clipboard.writeText(installText.value[installMode.value])
    message = copy.value.copied
  } catch {
    message = copy.value.copyFailed
  } finally {
    copyInProgress.value = false
  }
  if (attempt !== copyAttempt) return
  copyStatus.value = message
  copyTimer = setTimeout(() => { copyStatus.value = '' }, 2500)
}

onBeforeUnmount(() => {
  clearTimeout(scrollTimer)
  clearTimeout(copyTimer)
})
</script>

<template>
  <div class="hub-landing">
    <section class="hub-hero" aria-labelledby="hub-title">
      <div class="hub-shell hub-hero-grid">
        <div class="hub-intro">
          <h1 id="hub-title">{{ copy.title }}</h1>
          <p>{{ copy.intro }}</p>
          <div class="hub-actions">
            <a class="hub-primary" href="#local-install">{{ copy.deploy }} <span aria-hidden="true">↓</span></a>
            <a class="hub-secondary" :href="withBase(english ? '/en/quickstart.html' : '/quickstart.html')">{{ copy.start }}</a>
          </div>
        </div>

        <section class="hub-gallery" :aria-roledescription="copy.carousel" :aria-label="copy.gallery">
          <div class="hub-gallery-controls">
            <span class="hub-slide-count" aria-hidden="true">{{ active + 1 }} / {{ slides.length }}</span>
            <p class="hub-caption">{{ slides[active]!.description }}</p>
            <div class="hub-arrows">
              <button type="button" :aria-label="copy.previous" @click="moveSlide(-1)">←</button>
              <button type="button" :aria-label="copy.next" @click="moveSlide(1)">→</button>
            </div>
          </div>
          <div ref="track" class="hub-track" tabindex="0" role="group" :aria-label="copy.gallery" @scroll.passive="queueSlideUpdate">
            <figure
              v-for="(slide, index) in slides" :key="slide.file"
              role="group" :aria-roledescription="copy.slide" :aria-label="slideLabel(index)"
            >
              <img
                :src="withBase((english ? '/screenshots/en/' : '/screenshots/') + slide.file)" :alt="slide.description"
                :width="slide.width" :height="english ? (slide.englishHeight ?? slide.height) : slide.height" :loading="index === 0 ? 'eager' : 'lazy'"
                :fetchpriority="index === 0 ? 'high' : 'low'"
              >
            </figure>
          </div>
          <div class="hub-markers" role="group" :aria-label="copy.gallery">
            <button
              v-for="(slide, index) in slides" :key="slide.file"
              type="button" :aria-label="slideLabel(index)" :aria-current="index === active ? 'true' : undefined"
              :title="slide.title"
              @click="showSlide(index)"
            >
              <span class="hub-marker-label">{{ slide.title }}</span>
              <span class="hub-marker-number" aria-hidden="true">{{ index + 1 }}</span>
            </button>
          </div>
          <p class="hub-sr-only" role="status">{{ announcement }}</p>
        </section>
      </div>
    </section>

    <section class="hub-delivery" aria-labelledby="hub-delivery-title">
      <div class="hub-shell hub-delivery-inner">
        <header class="hub-delivery-header">
          <h2 id="hub-delivery-title">{{ copy.deliveryTitle }}</h2>
          <a :href="evidencePage">{{ copy.deliveryLink }} <span aria-hidden="true">→</span></a>
        </header>
        <ul class="hub-delivery-list">
          <li v-for="(source, index) in deliverySources" :key="source.title">
            <a :href="source.url || evidencePage + source.anchor">
              <span class="hub-delivery-mark">
                <img :src="withBase('/delivery/' + source.mark)" width="22" height="22" alt="">
              </span>
              <span class="hub-delivery-label">
                <strong>{{ source.title }}</strong>
                <span class="hub-delivery-detail">{{ copy.deliveryDetails[index] }}</span>
              </span>
            </a>
          </li>
        </ul>
      </div>
    </section>

    <section class="hub-shell hub-features" aria-labelledby="hub-features-title">
      <h2 id="hub-features-title">{{ copy.featuresTitle }}</h2>
      <ul class="hub-feature-list">
        <li v-for="feature in copy.features" :key="feature.path">
          <h3>{{ feature.title }}</h3>
          <p>{{ feature.description }}</p>
          <a :href="withBase(guide + feature.path + '.html' + (feature.anchor || ''))">{{ feature.label }} <span aria-hidden="true">→</span></a>
        </li>
      </ul>
    </section>

    <section id="local-install" class="hub-shell hub-install" aria-labelledby="hub-install-title">
      <div class="hub-install-info">
        <h2 id="hub-install-title">{{ copy.installTitle }}</h2>
        <p>{{ copy.install[installMode].intro }}</p>
        <p>{{ copy.install[installMode].detail }}</p>
        <a :href="withBase(guide + copy.install[installMode].path + '.html')">{{ copy.install[installMode].link }} <span aria-hidden="true">→</span></a>
      </div>
      <div class="hub-terminal">
        <div class="hub-terminal-toolbar">
          <div class="hub-install-tabs" role="tablist" :aria-label="copy.installTitle" @keydown="navigateInstallTabs">
            <button
              v-for="mode in installModes" :id="'hub-install-tab-' + mode" :key="mode"
              type="button" role="tab" :aria-selected="mode === installMode"
              :aria-controls="'hub-install-panel-' + mode" :tabindex="mode === installMode ? 0 : -1"
              @click="selectInstallMode(mode)"
            >{{ copy.install[mode].title }}</button>
          </div>
          <button type="button" :disabled="copyInProgress" @click="copyInstallText">{{ copy.install[installMode].copy }}</button>
        </div>
        <div
          v-for="mode in installModes" :id="'hub-install-panel-' + mode" :key="mode"
          role="tabpanel" :aria-labelledby="'hub-install-tab-' + mode" :hidden="mode !== installMode"
        >
          <pre :class="{ 'hub-agent-text': mode === 'agent' }" tabindex="0" :aria-label="copy.install[mode].title"><code v-text="installText[mode]" /></pre>
        </div>
        <p class="hub-copy-status" role="status">{{ copyInProgress ? copy.copying : copyStatus }}</p>
      </div>
    </section>
    <footer class="hub-shell hub-footer">
      <a href="https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/UPSTREAM.md">{{ copy.source }}</a>
    </footer>
  </div>
</template>

<style scoped>
.hub-landing {
  --hub-navy: #0c2036;
  --hub-panel: #142f4e;
  --hub-ice: #c8ddff;
  --hub-white: #f5f9ff;
  --hub-line: #617b98;
  --hub-ink: var(--vp-c-text-1);
  --hub-muted: var(--vp-c-text-2);
  --hub-border: var(--vp-c-divider);
  --hub-link: var(--vp-c-brand-1);
  color: var(--hub-ink);
}

.hub-shell {
  width: min(calc(100% - 3rem), 76rem);
  margin-inline: auto;
}

.hub-hero {
  background: radial-gradient(ellipse at 74% 25%, var(--hub-panel), var(--hub-navy) 76%);
  color: var(--hub-white);
}

.hub-hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  align-items: center;
  gap: clamp(1.5rem, 3vw, 3rem);
  padding-block: clamp(2.5rem, 5vw, 5rem);
}

.hub-intro {
  text-align: center;
}

.hub-intro h1 {
  margin: 0;
  font-family: 'Songti SC', 'Noto Serif CJK SC', Georgia, serif;
  font-size: clamp(1.9rem, 1.35rem + 1.6vw, 3rem);
  font-weight: 700;
  line-height: 1.18;
  text-wrap: balance;
}

.hub-intro p {
  max-width: 36ch;
  margin-block: 1rem 1.5rem;
  margin-inline: auto;
  color: var(--hub-ice);
  line-height: 1.75;
  text-wrap: balance;
}

.hub-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: .625rem;
}

.hub-actions a,
.hub-gallery button,
.hub-terminal button {
  min-height: 2.5rem;
  border: 1px solid var(--hub-line);
  border-radius: .5rem;
}

.hub-actions a,
.hub-terminal button {
  display: inline-flex;
  align-items: center;
  gap: .5rem;
  padding: .4rem .85rem;
  font-weight: 650;
}

.hub-primary {
  background: var(--hub-white);
  color: var(--hub-navy);
}

.hub-secondary {
  color: var(--hub-white);
}

.hub-gallery {
  container: hub-gallery / inline-size;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--hub-line);
  border-radius: .9rem;
  background: var(--hub-navy);
  box-shadow: 0 1.25rem 3.25rem rgb(0 0 0 / 25%);
}

.hub-gallery-controls,
.hub-terminal-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .75rem;
  padding: .5rem .875rem;
}

.hub-slide-count {
  flex: none;
  color: var(--hub-ice);
  font-variant-numeric: tabular-nums;
  font-size: .8125rem;
}

.hub-arrows {
  display: flex;
  flex: none;
  gap: .375rem;
}

.hub-gallery button,
.hub-terminal button {
  cursor: pointer;
}

.hub-arrows button {
  min-width: 2rem;
  min-height: 2rem;
  line-height: 1;
}

.hub-gallery button:hover,
.hub-terminal button:hover,
.hub-secondary:hover {
  background: var(--hub-panel);
}

.hub-track {
  position: relative;
  display: flex;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}

.hub-track:focus-visible {
  outline-offset: -2px;
}

@media (prefers-reduced-motion: no-preference) {
  .hub-track { scroll-behavior: smooth; }
}

.hub-track figure {
  display: grid;
  flex: 0 0 100%;
  min-width: 0;
  aspect-ratio: 1.77;
  place-items: center;
  overflow: hidden;
  margin: 0;
  scroll-snap-align: center;
  background: var(--hub-panel);
}

.hub-track img {
  display: block;
  width: 100%;
  height: 100%;
  max-height: 100%;
  object-fit: contain;
}

.hub-caption {
  flex: 1;
  min-width: 0;
  margin: 0;
  text-align: center;
  color: var(--hub-ice);
  line-height: 1.4;
  font-size: .8125rem;
  text-wrap: pretty;
}

.hub-markers {
  display: flex;
  justify-content: center;
  gap: .25rem;
  padding: .5rem .625rem;
}

.hub-markers button {
  flex: none;
  min-width: 1.5rem;
  min-height: 1.875rem;
  padding: .125rem .3125rem;
  border-color: transparent;
  border-radius: .375rem;
  color: var(--hub-ice);
  font-size: .75rem;
  line-height: 1.2;
  white-space: nowrap;
}

.hub-marker-label { display: none; }

@container hub-gallery (min-width: 36rem) {
  .hub-marker-label { display: inline; }
  .hub-marker-number { display: none; }
}

@media (pointer: coarse) {
  .hub-gallery button { min-height: 2.75rem; }
  .hub-arrows button { min-width: 2.75rem; }
}

.hub-markers button:hover {
  border-color: var(--hub-line);
}

.hub-markers button[aria-current="true"] {
  background: var(--hub-white);
  color: var(--hub-navy);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: .2em;
}

.hub-landing :is(a, button, [tabindex]):focus-visible {
  outline: 2px solid var(--hub-link);
  outline-offset: 2px;
}

.hub-hero :is(a, button, [tabindex]):focus-visible,
.hub-terminal :is(button, [tabindex]):focus-visible {
  outline-color: var(--hub-ice);
}

.hub-track[tabindex]:focus-visible,
.hub-terminal pre:focus-visible {
  outline-offset: -2px;
}

.hub-features {
  padding-block: clamp(2rem, 5vw, 4rem);
}

.hub-delivery {
  border-bottom: 1px solid var(--hub-border);
  background: var(--vp-c-bg-soft);
}

.hub-delivery-inner {
  padding-block: 1.5rem;
}

.hub-delivery-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: .375rem 1rem;
}

.hub-delivery-header a {
  display: inline-flex;
  align-items: center;
  gap: .375rem;
  min-height: 2.75rem;
  color: var(--hub-link);
  font-size: .875rem;
  font-weight: 650;
}

.hub-delivery-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: .5rem;
  padding: 0;
  margin: .75rem 0 0;
  list-style: none;
}

.hub-delivery-list a {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: .625rem;
  min-height: 100%;
  padding: .625rem .75rem;
  border: 1px solid var(--hub-border);
  border-radius: .5rem;
  background: var(--vp-c-bg);
}

.hub-delivery-mark {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 1px solid #dbe3ef;
  border-radius: .5rem;
  background: #f4f7fb;
}

.hub-delivery-mark img {
  width: 1.375rem;
  height: 1.375rem;
  object-fit: contain;
}

.hub-delivery-label {
  display: grid;
  gap: .15rem;
}

.hub-delivery-list strong {
  color: var(--hub-link);
  font-size: .875rem;
}

.hub-delivery-detail {
  color: var(--hub-muted);
  font-size: .8125rem;
  line-height: 1.4;
}

.hub-landing h2 {
  margin: 0;
  font-size: clamp(1.5rem, 1.25rem + 1vw, 2rem);
  font-weight: 700;
  line-height: 1.3;
}

.hub-feature-list {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: .75rem;
  padding: 0;
  margin: 1.25rem 0 0;
  list-style: none;
}

.hub-feature-list li {
  display: flex;
  flex-direction: column;
  gap: .55rem;
  padding: 1rem;
  border: 1px solid var(--hub-border);
  border-top: 3px solid var(--hub-link);
  border-radius: .625rem;
  background: var(--vp-c-bg-soft);
}

.hub-feature-list h3 {
  margin: 0;
  font-size: 1.0625rem;
  font-weight: 700;
}

.hub-feature-list p,
.hub-install-info p {
  color: var(--hub-muted);
  font-size: .9375rem;
  line-height: 1.6;
}

.hub-feature-list a {
  margin-top: auto;
  align-self: flex-start;
  padding-top: .3rem;
}

.hub-feature-list a,
.hub-install-info a,
.hub-footer a {
  color: var(--hub-link);
  font-weight: 600;
  font-size: .875rem;
}

.hub-landing a:hover {
  text-decoration: underline;
  text-underline-offset: .2em;
}

.hub-install {
  display: grid;
  grid-template-columns: minmax(14rem, .8fr) minmax(0, 1.2fr);
  align-items: start;
  gap: clamp(1rem, 4vw, 3rem);
  border-top: 1px solid var(--hub-border);
  padding-block: clamp(1.5rem, 4vw, 2.75rem);
  scroll-margin-top: 5rem;
}

.hub-install-info p {
  margin-block: .75rem;
  overflow-wrap: anywhere;
}

.hub-terminal {
  min-width: 0;
  border: 1px solid var(--hub-line);
  border-radius: .75rem;
  background: var(--hub-navy);
  color: var(--hub-white);
}

.hub-terminal-toolbar {
  flex-wrap: wrap;
  border-bottom: 1px solid var(--hub-line);
  font-size: .875rem;
}

.hub-install-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: .25rem;
}

.hub-install-tabs button {
  min-height: 2.25rem;
  border-color: transparent;
  padding-inline: .65rem;
  color: var(--hub-ice);
}

.hub-install-tabs button[aria-selected="true"] {
  border-color: var(--hub-line);
  background: var(--hub-panel);
  color: var(--hub-white);
}

.hub-terminal pre {
  overflow: auto;
  max-height: 16rem;
  margin: 0;
  padding: .875rem;
  font-family: var(--vp-font-family-mono);
  font-size: .8125rem;
  line-height: 1.55;
}

.hub-terminal .hub-agent-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.hub-copy-status {
  min-height: 2rem;
  padding-inline: .875rem;
  color: var(--hub-ice);
  font-size: .875rem;
}

.hub-footer {
  padding-block: .875rem 1.5rem;
  border-top: 1px solid var(--hub-border);
}

.hub-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (max-width: 56rem) {
  .hub-feature-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 50rem) {
  .hub-hero-grid { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 45rem) {
  .hub-shell { width: calc(100% - 2rem); }
  .hub-install { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 30rem) {
  .hub-feature-list { grid-template-columns: minmax(0, 1fr); }
}
</style>
