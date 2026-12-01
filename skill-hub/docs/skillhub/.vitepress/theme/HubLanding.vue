<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'

const { lang } = useData()
const english = computed(() => lang.value === 'en')
const guide = computed(() => english.value ? '/en/guide/' : '/guide/')
const copy = computed(() => english.value ? {
  title: 'The skill registry your team runs',
  intro: 'Publish agent skills, choose who can use them, and install the exact version your work depends on.',
  deploy: 'Deploy with Docker',
  start: 'Install your first skill',
  image: 'Luma Skill Hub home with skill search, popular downloads, and recent releases',
  caption: 'Skill registry · screenshot from a test installation',
  modesTitle: 'Choose how your team publishes',
  modes: [
    { title: 'Agile', description: 'Your own public skills go live after security checks. Owners review contributions.' },
    { title: 'Standard', description: 'Share one global space. Platform administrators review public releases.' },
    { title: 'Advanced', description: 'Manage several spaces with their own membership and review scopes.' },
  ],
  compare: 'Compare operating modes',
  source: 'Source and license',
} : {
  title: '团队自己的技能库',
  intro: '集中发布 Agent 技能，设置可见范围，按指定版本安装。',
  deploy: '用 Docker 部署',
  start: '安装首个技能',
  image: 'Luma Skill Hub 首页，展示技能搜索、热门下载和最新发布',
  caption: '技能库首页 · 测试环境截图',
  modesTitle: '按团队需要选择运营模式',
  modes: [
    { title: '敏捷', description: '自己的公开技能通过安全检查后生效。贡献由技能所有者审核。' },
    { title: '普通', description: '全员共用一个空间，公开发布由平台管理员审核。' },
    { title: '高级', description: '按空间管理成员和技能，各空间处理自己的审核。' },
  ],
  compare: '查看三档规则',
  source: '源码与许可证',
})
</script>

<template>
  <div class="hub-landing">
    <section class="hub-hero" aria-labelledby="hub-title">
      <div class="hub-shell">
        <div class="hub-intro">
          <h1 id="hub-title">{{ copy.title }}</h1>
          <p>{{ copy.intro }}</p>
          <div class="hub-actions">
            <a class="hub-primary" :href="withBase(guide + 'deployment.html')">{{ copy.deploy }} <span aria-hidden="true">↗</span></a>
            <a class="hub-secondary" :href="withBase(english ? '/en/quickstart.html' : '/quickstart.html')">{{ copy.start }}</a>
          </div>
        </div>
        <figure class="hub-preview">
          <img :src="withBase('/screenshots/luma-home.png')" :alt="copy.image" width="1440" height="860" fetchpriority="high">
          <figcaption>{{ copy.caption }}</figcaption>
        </figure>
      </div>
    </section>

    <section class="hub-modes hub-shell" aria-labelledby="hub-modes-title">
      <div class="hub-section-heading">
        <h2 id="hub-modes-title">{{ copy.modesTitle }}</h2>
        <a :href="withBase(guide + 'operating-modes.html')">{{ copy.compare }} <span aria-hidden="true">→</span></a>
      </div>
      <ul class="hub-mode-list">
        <li v-for="mode in copy.modes" :key="mode.title">
          <h3>{{ mode.title }}</h3>
          <p>{{ mode.description }}</p>
        </li>
      </ul>
      <a class="hub-source" href="https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/UPSTREAM.md">{{ copy.source }}</a>
    </section>
  </div>
</template>

<style scoped>
.hub-landing {
  --hub-navy: #0c2137;
  --hub-blue: #1d57ba;
  --hub-light-blue: #c8ddff;
  --hub-white: #f5f9ff;
  --hub-line: rgb(203 222 251 / 26%);
  --hub-ink: var(--vp-c-text-1);
  --hub-muted: var(--vp-c-text-2);
  --hub-border: var(--vp-c-divider);
  color: var(--hub-ink);
}

.hub-hero {
  background: radial-gradient(ellipse at 72% 65%, #244f83 0, var(--hub-navy) 69%);
  color: var(--hub-white);
}

.hub-shell {
  width: min(100% - 3rem, 75rem);
  margin-inline: auto;
}

.hub-hero .hub-shell {
  display: grid;
  grid-template-columns: minmax(17rem, .85fr) minmax(0, 1.6fr);
  align-items: center;
  gap: clamp(1.5rem, 4vw, 4rem);
  padding-block: clamp(3rem, 8vw, 6.75rem);
}

.hub-intro h1 {
  margin: 0;
  font-family: 'Songti SC', 'Noto Serif CJK SC', 'Georgia', serif;
  font-size: clamp(2.35rem, 1.25rem + 3vw, 4.25rem);
  font-weight: 700;
  line-height: 1.16;
  text-wrap: balance;
}

.hub-intro p {
  max-width: 32ch;
  margin-block: 1.25rem 1.75rem;
  color: var(--hub-light-blue);
  font-size: 1rem;
  line-height: 1.7;
}

.hub-actions {
  display: flex;
  flex-wrap: wrap;
  gap: .625rem;
}

.hub-actions a {
  display: inline-flex;
  min-height: 2.75rem;
  align-items: center;
  gap: .65rem;
  border: 1px solid var(--hub-line);
  border-radius: .4rem;
  padding: .55rem .9rem;
  font-weight: 650;
}

.hub-primary {
  background: var(--hub-white);
  color: var(--hub-navy);
}

.hub-secondary {
  color: var(--hub-white);
}

.hub-actions a:hover {
  border-color: var(--hub-light-blue);
  text-decoration: underline;
  text-underline-offset: .2em;
}

.hub-preview {
  min-width: 0;
  margin: 0;
  border: 1px solid var(--hub-line);
  border-radius: .85rem;
  background: var(--hub-navy);
  box-shadow: 0 1.5rem 4rem rgb(4 13 24 / 34%);
}

.hub-preview img {
  display: block;
  border-radius: .8rem .8rem 0 0;
  width: 100%;
  height: auto;
}

.hub-preview figcaption {
  padding: .65rem .9rem;
  color: var(--hub-light-blue);
  font-size: .8125rem;
}

.hub-modes {
  padding-block: clamp(2.25rem, 5vw, 4rem);
}

.hub-section-heading {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: .75rem 2rem;
  margin-bottom: 1.25rem;
}

.hub-section-heading h2 {
  margin: 0;
  font-size: clamp(1.35rem, 1.1rem + 1.3vw, 2rem);
  font-weight: 680;
  line-height: 1.3;
}

.hub-section-heading a,
.hub-source {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: .2em;
}

.hub-mode-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1.25rem;
  margin: 0 0 1.5rem;
  padding: 0;
  list-style: none;
}

.hub-mode-list li {
  padding-block: 1rem;
  border-block-start: 2px solid var(--hub-blue);
}

.hub-mode-list h3 {
  margin: 0 0 .4rem;
  font-size: 1rem;
  font-weight: 700;
}

.hub-mode-list p {
  margin: 0;
  color: var(--hub-muted);
  line-height: 1.6;
}

.hub-source {
  display: inline-block;
  border-top: 1px solid var(--hub-border);
  padding-block-start: .75rem;
  font-size: .875rem;
}

@media (max-width: 49rem) {
  .hub-shell {
    width: calc(100% - 2rem);
  }

  .hub-hero .hub-shell,
  .hub-mode-list {
    grid-template-columns: minmax(0, 1fr);
  }

  .hub-mode-list {
    gap: 0;
  }
}
</style>
