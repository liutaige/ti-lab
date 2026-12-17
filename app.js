// TI·LAB — client app (vanilla JS + WebUSB via nspirelink)
import { NspireLink, LINK_LOST, PRODUCT_IDS } from '/vendor/nspirelink/nspirelink.mjs';

const API_BASE = String(window.__TILAB_API_BASE__ || '').replace(/\/$/, '');
const api = (path) => API_BASE + path;

/* ------------------------------------------------------------------------- */
/* tiny helpers                                                              */
/* ------------------------------------------------------------------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const fmtBytes = (n) => {
  n = Number(n) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
};
const pad2 = (n) => String(n).padStart(2, '0');

function timeAgo(iso) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const d = Date.now() - t;
  if (d < 60000) return '刚刚';
  if (d < 3600000) return `${Math.floor(d / 60000)} 分钟前`;
  if (d < 86400000) return `${Math.floor(d / 3600000)} 小时前`;
  if (d < 86400000 * 30) return `${Math.floor(d / 86400000)} 天前`;
  return new Date(t).toLocaleDateString('zh-CN');
}

function mdInline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return t;
}

function mdToHtml(md) {
  const src = String(md || '').replace(/\r/g, '');
  if (!src.trim()) return '';
  const lines = src.split('\n');
  let html = '';
  let inList = false;
  const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { closeList(); continue; }
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (h) { closeList(); html += `<h4>${mdInline(h[1])}</h4>`; continue; }
    const li = line.match(/^[-*]\s+(.*)$/);
    if (li) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${mdInline(li[1])}</li>`; continue; }
    closeList();
    html += `<p>${mdInline(line)}</p>`;
  }
  closeList();
  return html;
}

/* ------------------------------------------------------------------------- */
/* icons                                                                     */
/* ------------------------------------------------------------------------- */
const IC = {
  arrow: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  arrowUp: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>',
  download: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0 4-4m-4 4-4-4M5 20h14"/></svg>',
  plug: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0zM12 17v4"/></svg>',
  check: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>',
  close: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  chevron: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  plus: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  sparkle: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2.5c.55 4.8 2.7 6.95 7.5 7.5-4.8.55-6.95 2.7-7.5 7.5-.55-4.8-2.7-6.95-7.5-7.5 4.8-.55 6.95-2.7 7.5-7.5Z" fill="currentColor"/></svg>',
  info: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  shield: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/><path d="m9 12 2.2 2.2L15.5 10"/></svg>',
  cpu: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/></svg>',
  book: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
  file: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/></svg>',
  issueOpen: '<svg class="icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"/><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z"/></svg>',
  issueClosed: '<svg class="icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M11.28 6.78a.75.75 0 0 0-1.06-1.06L7.25 8.69 5.78 7.22a.75.75 0 0 0-1.06 1.06l2 2a.75.75 0 0 0 1.06 0l3.5-3.5Z"/><path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0Zm-1.5 0a6.5 6.5 0 1 0-13 0 6.5 6.5 0 0 0 13 0Z"/></svg>',
  search: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'
};

/* ------------------------------------------------------------------------- */
/* state                                                                     */
/* ------------------------------------------------------------------------- */
const state = {
  data: null,
  route: { name: 'home' },
  seed: 'blue',
  link: null,
  device: null,
  calcFiles: [],
  conn: { status: 'idle', step: 0 },
  connectAttempt: 0,
  pendingInstall: null,
  install: null,
  dialog: null,
  issueFilter: { state: 'open', label: 'all', q: '', sort: 'newest' },
  activeIssueId: null
};

const app = $('#app');
const dialog = $('#app-dialog');
const toastStack = $('#toast-stack');

const ISSUE_SORTS = [['newest', '最新创建'], ['oldest', '最早创建'], ['comments', '评论最多'], ['updated', '最近更新']];
const CONN_STEPS = ['在弹窗中选择设备', '打开 USB 接口', '与计算器握手', '读取设备信息'];

/* ------------------------------------------------------------------------- */
/* boot                                                                      */
/* ------------------------------------------------------------------------- */
async function boot() {
  initSeed();
  bindHeader();
  bindDialog();
  bindGlobalEvents();

  const minDelay = sleep(900);
  try {
    const res = await fetch(api('/api/bootstrap'), { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    $('#boot-text').textContent = '准备好了';
  } catch (err) {
    $('#boot-text').textContent = `加载失败：${err.message || err}`;
    return;
  }
  await minDelay;

  const bootScreen = $('#boot-screen');
  bootScreen.classList.add('is-done');
  setTimeout(() => bootScreen.remove(), 650);

  renderRoute({ scroll: false, animate: false });
  updateHeaderState();
  setupUsbEvents();
}

function initSeed() {
  let seed = 'blue';
  try { seed = localStorage.getItem('tilab-seed') || 'blue'; } catch { /* ignore */ }
  if (!['blue', 'green', 'orange', 'purple'].includes(seed)) seed = 'blue';
  applySeed(seed, false);
}

function applySeed(seed, animate = true) {
  if (!['blue', 'green', 'orange', 'purple'].includes(seed)) seed = 'blue';
  if (animate) {
    document.documentElement.classList.add('theme-anim');
    setTimeout(() => document.documentElement.classList.remove('theme-anim'), 450);
  }
  state.seed = seed;
  document.documentElement.dataset.seed = seed;
  try { localStorage.setItem('tilab-seed', seed); } catch { /* ignore */ }
  $$('.seed-dot').forEach((b) => {
    const on = b.dataset.seed === seed;
    b.classList.toggle('is-active', on);
    if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

/* ------------------------------------------------------------------------- */
/* header                                                                    */
/* ------------------------------------------------------------------------- */
function bindHeader() {
  const header = $('#site-header');
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const menuBtn = $('#menu-button');
  const menu = $('#mobile-nav');
  menuBtn.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !e.target.closest('#site-header')) closeMobileMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) closeMobileMenu();
  });
}
function closeMobileMenu() {
  const menu = $('#mobile-nav');
  const btn = $('#menu-button');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-label', '打开菜单');
}

function shortDeviceName(info) {
  const n = (info && info.name) || '计算器';
  return n.replace(/^TI-Nspire\s*/i, '').replace(/\s+Handheld$/i, '');
}

function updateHeaderState() {
  const route = state.route || { name: 'home' };
  $$('[data-nav]').forEach((a) => {
    const on = (a.dataset.nav === 'home' && route.name === 'home') ||
      (a.dataset.nav === 'project' && route.name === 'project') ||
      (a.dataset.nav === 'guide' && route.name === 'guide') ||
      (a.dataset.nav === 'issues' && route.name === 'issues');
    a.classList.toggle('is-active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const btn = $('#connect-button');
  const label = $('#connect-label');
  if (state.link) {
    btn.classList.add('is-connected');
    label.textContent = `${shortDeviceName(state.device)} · 已连接`;
    btn.setAttribute('aria-label', `已连接：${state.device?.name || '计算器'}，点击查看设备`);
  } else {
    btn.classList.remove('is-connected');
    label.textContent = '连接计算器';
    btn.setAttribute('aria-label', '连接计算器');
  }
  const cnt = state.data?.issueCounts?.open || 0;
  const nc = $('#nav-issue-count');
  if (nc) { nc.textContent = cnt > 99 ? '99+' : String(cnt); nc.hidden = cnt === 0; }
}

/* ------------------------------------------------------------------------- */
/* router                                                                    */
/* ------------------------------------------------------------------------- */
function parseRoute(pathname) {
  if (pathname === '/' || pathname === '') return { name: 'home' };
  if (pathname === '/guide') return { name: 'guide' };
  if (pathname === '/issues') return { name: 'issues' };
  const m = pathname.match(/^\/projects\/([a-z0-9-]+)\/?$/);
  if (m) return { name: 'project', slug: m[1] };
  return { name: 'notfound' };
}

function titleFor(route) {
  if (route.name === 'project') {
    const p = projectBySlug(route.slug);
    return p ? `${p.name} — TI·LAB` : '找不到项目 — TI·LAB';
  }
  if (route.name === 'guide') return '安装指南 — TI·LAB';
  if (route.name === 'issues') return '建议与 Issue — TI·LAB';
  return 'TI·LAB — TI-Nspire 项目槽位';
}

function showTopProgress() {
  const p = $('#top-progress');
  p.classList.remove('is-done');
  p.classList.add('is-active');
  requestAnimationFrame(() => { p.querySelector('span').style.transform = 'scaleX(.72)'; });
}
function finishTopProgress() {
  const p = $('#top-progress');
  p.classList.remove('is-active');
  p.classList.add('is-done');
  setTimeout(() => p.classList.remove('is-done'), 260);
}

function navigate(path) {
  const current = location.pathname + location.search + location.hash;
  if (path === current) { closeMobileMenu(); return; }
  closeMobileMenu();
  showTopProgress();
  const run = () => {
    history.pushState({}, '', path);
    renderRoute({ scroll: true, animate: true });
    window.scrollTo(0, 0);
  };
  if (document.startViewTransition && !prefersReducedMotion()) {
    try { document.startViewTransition(run); } catch { run(); }
  } else {
    run();
  }
  setTimeout(finishTopProgress, 160);
}

function renderRoute({ scroll = true, animate = true } = {}) {
  const route = parseRoute(location.pathname);
  state.route = route;
  const previousY = window.scrollY;

  let html;
  if (!state.data) {
    html = '';
  } else if (route.name === 'home') {
    html = viewHome();
  } else if (route.name === 'project') {
    html = viewProject(route.slug);
  } else if (route.name === 'guide') {
    html = viewGuide();
  } else if (route.name === 'issues') {
    html = viewIssues();
  } else {
    html = viewNotFound();
  }

  app.innerHTML = animate ? `<div class="page-enter">${html}</div>` : html;
  document.title = titleFor(route);
  updateHeaderState();

  if (scroll) {
    window.scrollTo(0, 0);
    if (location.hash) {
      requestAnimationFrame(() => scrollToHash());
    }
  } else {
    window.scrollTo(0, previousY);
  }
}

function scrollToHash() {
  const raw = location.hash.slice(1);
  if (!raw) return;
  let id;
  try { id = decodeURIComponent(raw); } catch { id = raw; }
  const el = document.getElementById(id);
  if (!el) return;
  if (el.tagName === 'DETAILS') el.open = true;
  setTimeout(() => el.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }), 40);
}

/* ------------------------------------------------------------------------- */
/* data helpers                                                              */
/* ------------------------------------------------------------------------- */
function projectBySlug(slug) {
  return state.data?.projects.find((p) => p.slug === slug) || null;
}
function releasesFor(slug) {
  return (state.data?.releases || []).filter((r) => r.slug === slug);
}
function releaseById(id) {
  return state.data?.releases.find((r) => r.id === id) || null;
}
function latestFor(slug) {
  const p = projectBySlug(slug);
  return p?.latest || releasesFor(slug)[0] || null;
}
function installedStatus(rel) {
  const f = state.calcFiles.find((x) => !x.dir && x.name === rel.file);
  if (!f) return null;
  return f.size === rel.size ? 'same' : 'different';
}
function installedBadge(rel) {
  const s = installedStatus(rel);
  if (!s) return '';
  return s === 'same' ? '<span class="pill pill-green">已安装</span>' : '<span class="pill pill-yellow">大小不同</span>';
}
function notesBlock(rel) {
  const html = mdToHtml(rel.notes);
  if (html) return html;
  return '<div class="empty-notes">这个版本还没有更新说明。</div>';
}

/* ------------------------------------------------------------------------- */
/* view: home                                                                */
/* ------------------------------------------------------------------------- */
function viewHome() {
  const d = state.data;
  const p = d.projects.find((x) => x.slug === 'tidebreak') || d.projects[0];
  if (!p) return `<div class="container section"><div class="issue-empty"><strong>还没有项目</strong><p>用无头发布添加第一个项目。</p></div></div>`;
  const rels = releasesFor(p.slug);
  const latest = p.latest || rels[0];
  const slots = d.site.slots;
  const bySlot = new Map(d.projects.map((x) => [x.slot, x]));

  let slotsHtml = '';
  for (let i = 1; i <= slots; i++) {
    const proj = bySlot.get(i);
    if (proj) {
      const rs = releasesFor(proj.slug);
      const lat = proj.latest || rs[0];
      slotsHtml += `
      <a class="slot-card" href="/projects/${esc(proj.slug)}" data-link aria-label="打开 ${esc(proj.name)} 项目">
        <div class="slot-head"><span class="slot-label">SLOT ${pad2(i)} · ACTIVE</span><span class="slot-arrow" aria-hidden="true">↗</span></div>
        <div class="slot-body">
          <div class="slot-info">
            <h3 class="slot-name">${esc(proj.name)}</h3>
            <div class="slot-alias">${esc(proj.alias || '')} · ${esc(proj.kicker || '')}</div>
            <p class="slot-tagline">${esc(proj.tagline || '')}</p>
            <div class="tag-row">${(proj.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
            <div class="slot-meta"><span>最新 ${esc(lat?.version || '—')}</span><span>${rs.length} 个版本</span><span>${proj.requiresNdless ? '需要 Ndless' : '免越狱'}</span></div>
          </div>
          <div class="slot-shot-wrap"><img src="${esc(proj.preview)}" alt="${esc(proj.name)} 游戏画面" loading="lazy"></div>
        </div>
      </a>`;
    } else {
      slotsHtml += `
      <div class="slot-empty">
        <div class="slot-empty-head"><span class="slot-label">SLOT ${pad2(i)}</span><span class="slot-empty-mark" aria-hidden="true">+</span></div>
        <div><div class="slot-empty-text">空闲槽位</div><div class="slot-empty-note">留给下一个项目</div></div>
      </div>`;
    }
  }

  const howto = [
    ['01', '插上线', '把计算器顶部的 mini-USB 口接到电脑，按 ON 唤醒。'],
    ['02', '点连接', '点右上角的「连接计算器」，等浏览器弹出设备选择器。'],
    ['03', '选设备', '在弹窗里选 TI-Nspire CX II，再点「连接」。'],
    ['04', '安装', '在项目页点「安装最新版」，等进度走完就开玩。']
  ];

  const timeline = rels.map((r) => `
    <li class="${r.latest ? 'is-latest' : ''}">
      <a href="/projects/${esc(p.slug)}#release-${esc(r.id)}" data-link>
        <span class="tl-dot" aria-hidden="true"></span>
        <span class="tl-v">${esc(r.version)}</span>
        <span class="tl-date">${esc(r.date)}</span>
        ${r.latest ? '<span class="tl-badge">最新</span>' : ''}
        <span class="tl-size">${fmtBytes(r.size)}</span>
      </a>
    </li>`).join('');

  return `
  <section class="hero-section">
    <div class="container hero-grid">
      <article class="hero-card">
        <div class="hero-kicker"><span class="pill">● TI-NSPIRE CX II · PROJECT HUB</span><span class="pill pill-quiet">WebUSB · 无需驱动</span></div>
        <h1>TI-Nspire <span class="hl">CX II</span><br>项目站</h1>
        <p class="lede">浏览 Tidebreak 的项目、历史版本和更新说明；通过 WebUSB 把 .tns 文件安装到计算器。</p>
        <div class="hero-actions">
          <button type="button" class="btn btn-primary btn-xl" data-action="connect">${IC.plug} 连接计算器</button>
          <a class="btn btn-tonal btn-xl" href="/projects/${esc(p.slug)}" data-link>浏览 ${esc(p.name)} ${IC.arrow}</a>
        </div>
        <p class="hero-chips"><span>${IC.check} WebUSB 直传</span><span>${IC.check} 无需安装软件</span><span>${IC.check} 支持历史版本</span></p>
      </article>

      <div class="hero-bento">
        <a class="bento bento-blue" href="/projects/${esc(p.slug)}" data-link>
          <span class="bento-label">SLOT ${pad2(p.slot)} · ACTIVE</span>
          <span class="bento-arrow" aria-hidden="true">↗</span>
          <h2>${esc(p.name)}</h2>
          <div class="bento-sub">${esc(p.alias || '')} · ${esc(p.kicker || '')}</div>
          <img class="bento-shot" src="${esc(p.preview)}" alt="" loading="lazy">
          <div class="bento-foot"><span>最新 ${esc(latest?.version || '—')}</span></div>
        </a>
        <div class="bento bento-green"><span class="bento-label">LATEST</span><div class="bento-num">${esc(latest?.version || '—')}</div><div class="bento-footnote">最新版本</div></div>
        <div class="bento bento-yellow"><span class="bento-label">VERSIONS</span><div class="bento-num">${rels.length}</div><div class="bento-footnote">个历史版本</div></div>
        <a class="bento bento-red" href="/guide" data-link><span class="bento-icon">${IC.plug}</span><p>通过 WebUSB 把 .tns 文件安装到计算器。</p><span class="bento-link">WebUSB 直传 →</span></a>
      </div>
    </div>
  </section>

  <section class="container section" id="slots">
    <div class="section-head">
      <div class="section-head-copy">
        <span class="eyebrow">PROJECT SLOTS</span>
        <h2 class="section-title">项目槽位</h2>
        <p class="section-sub">${d.projects.length} 个已启用，${slots - d.projects.length} 个空闲。</p>
      </div>
    </div>
    <div class="slot-grid">${slotsHtml}</div>
  </section>

  <section class="container section" id="latest">
    <div class="section-head">
      <div class="section-head-copy">
        <span class="eyebrow">LATEST RELEASE</span>
        <h2 class="section-title">最新发布</h2>
      </div>
      <a class="btn btn-ghost" href="/projects/${esc(p.slug)}" data-link>全部 ${rels.length} 个版本 ${IC.arrow}</a>
    </div>
    <div class="latest-card">
      <div class="latest-main">
        <div class="pill-row"><span class="pill">${esc(p.name)}</span><span class="pill pill-quiet">${esc(latest?.date || '')}</span></div>
        <div class="latest-version"><span class="v">v</span>${esc(latest?.version || '—')}</div>
        <h3 class="latest-title">${esc(latest?.title || `${p.name} ${latest?.version || ''}`)}</h3>
        ${latest?.summary ? `<p class="latest-summary">${esc(latest.summary)}</p>` : (latest?.notes?.trim() ? '' : '<p class="latest-summary">这个版本还没有更新说明。</p>')}
        <div class="latest-actions">
          <button type="button" class="btn btn-primary btn-xl" data-install="${esc(latest.id)}">${IC.plug} 安装 ${esc(latest.version)}</button>
          <a class="btn btn-outline btn-xl" href="/projects/${esc(p.slug)}" data-link>查看更新说明 ${IC.arrow}</a>
        </div>
        <div class="latest-meta"><span>${esc(latest.file)}</span><span>${fmtBytes(latest.size)}</span><span>SHA-256 <code>${esc(String(latest.sha256 || '').slice(0, 12))}…</code></span></div>
      </div>
      <aside class="latest-side">
        <h4>版本时间线</h4>
        <ul class="timeline">${timeline}</ul>
      </aside>
    </div>
  </section>

  <section class="container section" id="howto">
    <div class="section-head">
      <div class="section-head-copy">
        <span class="eyebrow">HOW IT WORKS</span>
        <h2 class="section-title">安装步骤</h2>
        <p class="section-sub">点击查看完整图文教程，包括浏览器设备选择弹窗的图解。</p>
      </div>
      <a class="btn btn-ghost" href="/guide" data-link>完整图文教程 ${IC.arrow}</a>
    </div>
    <div class="howto-grid">
      ${howto.map(([n, t, d2]) => `<div class="howto-card"><span class="howto-num">${n}</span><h3>${t}</h3><p>${d2}</p></div>`).join('')}
    </div>
    <a class="howto-banner" href="/guide" data-link>
      <img src="/images/usb-chooser.png" alt="Chrome WebUSB 设备选择器截图" loading="lazy">
      <div><h3>看不懂浏览器的设备选择弹窗？</h3><p>它是在问你允许哪个 USB 设备连接。图文教程会告诉你每一步点哪里。</p></div>
      <span class="banner-arrow" aria-hidden="true">→</span>
    </a>
  </section>

  <section class="container section" id="feedback">
    <div class="feedback-card">
      <div>
        <span class="eyebrow">FEEDBACK</span>
        <h2>反馈与 issue</h2>
        <p>提交 bug、建议或问题。反馈会出现在 issue 列表，也可以在 Mac 上用 <code>ti-games issues</code> 查看。</p>
        <div class="feedback-actions">
          <button type="button" class="btn btn-white btn-lg" data-action="new-issue">＋ 提个建议 / 报 issue</button>
          <a class="btn btn-outline btn-lg" href="/issues" data-link>查看全部反馈 ${IC.arrow}</a>
        </div>
      </div>
      <div class="feedback-stats is-three">
        <div class="feedback-stat"><strong>${d.issueCounts.all}</strong><span>全部反馈</span></div>
        <div class="feedback-stat"><strong>${d.issueCounts.open}</strong><span>打开中</span></div>
        <div class="feedback-stat"><strong>${d.issueCounts.closed}</strong><span>已关闭</span></div>
      </div>
    </div>
  </section>`;
}

/* ------------------------------------------------------------------------- */
/* view: project                                                             */
/* ------------------------------------------------------------------------- */
function viewProject(slug) {
  const p = projectBySlug(slug);
  if (!p) return viewNotFound();
  const rels = releasesFor(slug);
  const latest = p.latest || rels[0];
  if (!latest) {
    return `<div class="container section"><div class="issue-empty"><strong>${esc(p.name)} 还没有发布</strong><p>等待第一次无头发布。</p></div></div>`;
  }
  const installed = installedStatus(latest) === 'same';

  const releases = rels.map((r) => `
    <details class="release" id="release-${esc(r.id)}"${r.latest ? ' open' : ''}>
      <summary>
        <span class="release-version">${esc(r.version)}</span>
        <span class="release-head-main">
          <span class="release-title">${esc(r.title || `${p.name} ${r.version}`)}</span>
          <span class="release-meta">${esc(r.date)} · ${fmtBytes(r.size)}</span>
        </span>
        <span class="release-badges">
          ${r.latest ? '<span class="pill">最新</span>' : ''}
          ${installedBadge(r)}
        </span>
        <span class="release-chevron" aria-hidden="true">${IC.chevron}</span>
      </summary>
      <div class="release-body">
        <div class="notes">${notesBlock(r)}</div>
        <aside class="release-side">
          <dl>
            <dt>文件</dt><dd>${esc(r.file)}</dd>
            <dt>大小</dt><dd>${fmtBytes(r.size)}</dd>
            <dt>SHA-256</dt><dd>${esc(String(r.sha256 || '').slice(0, 16))}…</dd>
          </dl>
          <button type="button" class="btn btn-primary" data-install="${esc(r.id)}">${IC.plug} 安装此版本</button>
          <a class="btn btn-outline" href="${API_BASE}/api/releases/${encodeURIComponent(r.id)}/download" download>${IC.download} 下载 .tns</a>
        </aside>
      </div>
    </details>`).join('');

  const gallery = (p.gallery || []).map((g) => `
    <figure><img src="${esc(g.src)}" alt="${esc(g.alt || '')}" loading="lazy"><figcaption>${esc(g.alt || '')}</figcaption></figure>`).join('');

  return `
  <section class="container project-hero">
    <a class="crumb" href="/" data-link>← 所有项目</a>
    <div class="project-hero-card">
      <div class="project-hero-copy">
        <div class="pill-row"><span class="pill">SLOT ${pad2(p.slot)} · ACTIVE</span><span class="pill pill-quiet">${esc(p.kicker || '')}</span></div>
        <h1>${esc(p.name)}<span class="alias">${esc(p.alias || '')}</span></h1>
        <p class="project-tagline">${esc(p.tagline || '')}</p>
        <div class="tag-row">${(p.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        <div class="project-hero-actions">
          <button type="button" class="btn btn-primary btn-xl" data-install="${esc(latest.id)}">${IC.plug} ${installed ? '重新安装' : '安装最新版'} ${esc(latest.version)}</button>
          <a class="btn btn-outline btn-xl" href="${API_BASE}/api/releases/${encodeURIComponent(latest.id)}/download" download>${IC.download} 下载 .tns</a>
        </div>
        <p class="fine">${p.requiresNdless ? '需要 Ndless · ' : ''}最新 ${esc(latest.version)} · ${esc(latest.date)} · ${fmtBytes(latest.size)}</p>
      </div>
      <div class="project-hero-shot">
        <div class="screen-frame"><img src="${esc(p.preview)}" alt="${esc(p.name)} 游戏画面"></div>
        <span class="floating-chip">v${esc(latest.version)} · ${esc(latest.date)}</span>
      </div>
    </div>
  </section>

  <section class="container section" id="versions">
    <div class="section-head">
      <div class="section-head-copy">
        <span class="eyebrow">VERSION HISTORY</span>
        <h2 class="section-title">版本历史</h2>
        <p class="section-sub">展开任意版本查看更新说明。点「安装此版本」可以直接写进计算器。</p>
      </div>
    </div>
    <div class="release-list">${releases}</div>
  </section>

  ${gallery ? `<section class="container section">
    <div class="section-head">
      <div class="section-head-copy"><span class="eyebrow">SCREENSHOTS</span><h2 class="section-title">游戏画面</h2></div>
    </div>
    <div class="gallery-grid">${gallery}</div>
  </section>` : ''}

  <section class="container section">
    <div class="about-grid">
      <div class="about-card about-blue">
        <h3>需要 Ndless</h3>
        <p>Tidebreak 是 C 写的 Ndless 原生程序，需要一台已安装 Ndless 的 TI-Nspire CX II / CX II CAS。还没装的话，先看 <a href="https://ndless.me" target="_blank" rel="noopener" style="text-decoration:underline">ndless.me</a> 的说明。</p>
      </div>
      <div class="about-card about-yellow">
        <h3>存档与回退</h3>
        <p>存档是 <code>.sav.tns</code>，和游戏放在同一个目录。安装新版不会覆盖存档；回退旧版本前，建议先备份。</p>
        <p style="margin-top:10px"><a href="/guide" data-link style="text-decoration:underline;font-weight:600">查看安装指南 →</a></p>
      </div>
    </div>
  </section>`;
}

/* ------------------------------------------------------------------------- */
/* view: guide                                                               */
/* ------------------------------------------------------------------------- */
function viewGuide() {
  return `
  <section class="container guide-hero">
    <div class="guide-hero-card">
      <span class="pill">INSTALL GUIDE</span>
      <h1>安装指南</h1>
      <p>不用装桌面软件。电脑版 Chrome / Edge 的 WebUSB 会把 .tns 文件直接写进 TI-Nspire CX II。</p>
      <nav class="guide-toc" aria-label="指南目录">
        <a href="#prepare">准备</a><a href="#step-1">插线</a><a href="#step-2">点连接</a><a href="#step-3">看懂弹窗</a><a href="#step-4">等待连接</a><a href="#step-5">一键安装</a><a href="#step-6">计算器打开</a><a href="#ndless">Ndless</a><a href="#guide-faq">FAQ</a>
      </nav>
    </div>
  </section>

  <div class="container guide-layout">
    <aside class="guide-side" aria-label="指南目录">
      <a href="#prepare"><span class="side-num">00</span>先确认三件事</a>
      <a href="#step-1"><span class="side-num">01</span>插线，唤醒计算器</a>
      <a href="#step-2"><span class="side-num">02</span>点「连接计算器」</a>
      <a href="#step-3"><span class="side-num">03</span>看懂浏览器弹窗</a>
      <a href="#step-4"><span class="side-num">04</span>等待连接</a>
      <a href="#step-5"><span class="side-num">05</span>选择版本，一键安装</a>
      <a href="#step-6"><span class="side-num">06</span>在计算器上打开</a>
      <a href="#ndless"><span class="side-num">07</span>Tidebreak 与 Ndless</a>
      <a href="#guide-faq"><span class="side-num">08</span>还是不行？</a>
    </aside>

    <article class="guide-content">
      <section class="guide-step" id="prepare">
        <div class="guide-step-head"><span class="guide-step-num">00</span><h2>先确认三件事</h2></div>
        <div class="guide-checklist">
          <div class="guide-check">${IC.cpu}<strong>TI-Nspire CX II</strong><span>CX II 或 CX II CAS。Tidebreak 需要 Ndless。</span></div>
          <div class="guide-check">${IC.plug}<strong>USB 数据线</strong><span>接计算器顶部的 mini-USB 口。</span></div>
          <div class="guide-check">${IC.book}<strong>电脑版 Chrome / Edge</strong><span>Safari、Firefox、手机浏览器不支持 WebUSB。</span></div>
        </div>
        <div class="guide-callout blue">${IC.info}<div>本站的传输是在浏览器里直接跟 USB 设备说话，文件不经过服务器。服务器只提供 .tns 文件和版本信息。</div></div>
      </section>

      <section class="guide-step" id="step-1">
        <div class="guide-step-head"><span class="guide-step-num">01</span><h2>插线，唤醒计算器</h2></div>
        <p>把 USB 线插到计算器顶部的 mini-USB 口，另一头插电脑。按 <strong>ON</strong> 让计算器保持开机。</p>
        <ul>
          <li>先关掉 TI-Nspire 电脑软件、TI-Nspire Connect，或其他已经连着计算器的标签页——同一时间只能有一个程序占用它。</li>
          <li>如果使用的是只有 USB-C 口的 Mac，请用 USB-C 转 USB-A 的转接器。</li>
        </ul>
      </section>

      <section class="guide-step" id="step-2">
        <div class="guide-step-head"><span class="guide-step-num">02</span><h2>点「连接计算器」</h2></div>
        <p>在网站右上角（或首页的蓝色按钮）点 <strong>连接计算器</strong>。浏览器会弹出一个设备选择窗口。</p>
        <p>如果浏览器之前已经授权过这台计算器，可能会直接连上，不再弹窗。</p>
      </section>

      <section class="guide-step" id="step-3">
        <div class="guide-step-head"><span class="guide-step-num">03</span><h2>看懂浏览器这个弹窗</h2></div>
        <p>这是 Chrome / Edge 的 <strong>WebUSB 设备选择器</strong>。它只是在问：「允许这个网站和哪一个 USB 设备说话？」它不是下载，也不会自动传文件。</p>
        <div class="usb-figure">
          <div class="usb-shot">
            <img src="/images/usb-chooser.png" alt="Chrome 的 WebUSB 设备选择器：TI-Nspire CX II Handheld，取消与连接按钮">
            <span class="usb-badge b1" aria-hidden="true">1</span>
            <span class="usb-badge b2" aria-hidden="true">2</span>
            <span class="usb-badge b3" aria-hidden="true">3</span>
          </div>
          <ul class="usb-legend">
            <li><span class="n">1</span><span><strong>顶部标题</strong>：显示正在请求的网站。截图里是 TI 官方的 nspireconnect.ti.com；本站会显示当前站点域名。操作完全一样。</span></li>
            <li><span class="n">2</span><span><strong>设备列表</strong>：选中 <strong>TI-Nspire(tm) CX II Handheld</strong>（CAS 版名字里可能带 CAS）。</span></li>
            <li><span class="n">3</span><span><strong>「连接」/「取消」</strong>：点「连接」才会继续；点「取消」则什么都不发生。</span></li>
          </ul>
        </div>
        <div class="guide-callout">${IC.info}<div><strong>列表是空的？</strong> 检查线是否插好、计算器是否开机；换一根能传数据的线；确认用的是 Chrome / Edge；关掉其他占用计算器的软件后再点一次「连接计算器」。</div></div>
        <ul>
          <li><strong>同时列出多个设备？</strong> 拔掉不用的计算器，重新点一次连接；选中型号带 CX II 的那一行。</li>
          <li><strong>不小心点了取消？</strong> 没关系，重新点「连接计算器」再来一次。</li>
        </ul>
      </section>

      <section class="guide-step" id="step-4">
        <div class="guide-step-head"><span class="guide-step-num">04</span><h2>等待连接</h2></div>
        <p>选好设备并点「连接」后，网站会依次：打开 USB 接口 → 与计算器握手 → 读取设备信息。成功后会显示型号、OS 版本和剩余空间。</p>
        <ul>
          <li>连接期间别拔线，也别同时开别的传输软件。</li>
          <li>出现失败提示？按提示操作；大多数是设备被占用，或 USB 线松了。</li>
        </ul>
      </section>

      <section class="guide-step" id="step-5">
        <div class="guide-step-head"><span class="guide-step-num">05</span><h2>选择版本，一键安装</h2></div>
        <p>打开 <a href="/projects/tidebreak" data-link>Tidebreak 项目页</a>，点「安装最新版」；或者在「版本历史」里展开任意版本，点「安装此版本」。</p>
        <ul>
          <li>安装过程会显示进度：获取安装包 → 写入计算器 → 校验。</li>
          <li>安装文件会放在 My Documents（根目录），例如 <code>MC@TI_v4.2.tns</code>。同名文件会被覆盖。</li>
          <li>安装完成后，版本列表里会显示「已安装」。</li>
        </ul>
      </section>

      <section class="guide-step" id="step-6">
        <div class="guide-step-head"><span class="guide-step-num">06</span><h2>在计算器上打开</h2></div>
        <p>按计算器上的 <strong>Home</strong> 键 → 进入「我的文档 / My Documents」→ 找到刚传进去的 <code>MC@TI_v4.2.tns</code> → 按 <strong>Enter</strong> 打开。</p>
        <p>用触控板上下选择文件，Enter 确认。Tidebreak 启动时会有加载画面，稍等几秒。</p>
      </section>

      <section class="guide-step" id="ndless">
        <div class="guide-step-head"><span class="guide-step-num">07</span><h2>Tidebreak 需要 Ndless</h2></div>
        <p>Tidebreak 是 C 写的原生程序，需要先给计算器装好 Ndless，并且 OS 版本在 Ndless 的支持范围内。</p>
        <div class="guide-callout red">${IC.info}<div>Ndless 是第三方工具。安装前请阅读 <a href="https://ndless.me" target="_blank" rel="noopener">ndless.me</a> 的说明，并先备份计算器里的数据。</div></div>
        <ul>
          <li>安装 Tidebreak 不会清除存档：存档是 <code>.sav.tns</code>，留在同一个目录里。</li>
          <li>想回退？在版本历史里安装旧版本即可；保险起见，先备份存档。</li>
        </ul>
      </section>

      <section class="guide-step" id="guide-faq">
        <div class="guide-step-head"><span class="guide-step-num">08</span><h2>还是不行？</h2></div>
        <div class="faq-list">
          <details class="faq-item"><summary>点了「连接计算器」没有任何反应</summary><p>确认你用的是电脑版 Chrome 或 Edge（不是 Safari、Firefox、微信内置浏览器或手机浏览器）。如果浏览器显示「不支持 WebUSB」，换浏览器打开本页。</p></details>
          <details class="faq-item"><summary>弹窗里的设备列表是空的</summary><p>先确认计算器已开机、线插紧；换一根能传数据的 USB 线；关掉 TI-Nspire 软件、TI-Nspire Connect 和其他占用计算器的标签页。然后重新点「连接计算器」。</p></details>
          <details class="faq-item"><summary>提示「无法打开计算器」或「被占用」</summary><p>说明有别的程序或标签页正在使用计算器。关掉它们，拔掉 USB 线再插上，刷新本页后再试一次。</p></details>
          <details class="faq-item"><summary>安装到一半提示超时或断开</summary><p>检查 USB 线是否松动，保持计算器开机，再重新点一次安装。传输会从头开始。</p></details>
          <details class="faq-item"><summary>文件传进去了，计算器上找不到</summary><p>文件放在 My Documents 根目录，文件名是 <code>MC@TI_v4.2.tns</code> 这类。按 Home 进入文件浏览器，在「我的文档」里找。</p></details>
          <details class="faq-item"><summary>TI 官方的 nspireconnect.ti.com 也能用吗？</summary><p>可以。TI 的网页工具也能传 .tns 文件。本站把版本历史、更新说明和安装按钮放在一起，可以一键传最新版，也能查看历史版本。</p></details>
        </div>
      </section>
    </article>
  </div>`;
}

/* ------------------------------------------------------------------------- */
/* view: issues                                                              */
/* ------------------------------------------------------------------------- */
const DEFAULT_LABELS = [
  { name: 'bug', color: 'd73a4a', description: "Something isn't working" },
  { name: 'enhancement', color: 'a2eeef', description: 'New feature or request' },
  { name: 'question', color: 'd876e3', description: 'Further information is requested' },
  { name: 'documentation', color: '0075ca', description: 'Improvements or additions to documentation' },
  { name: 'help wanted', color: '008672', description: 'Extra attention is needed' },
  { name: 'good first issue', color: '7057ff', description: 'Good for newcomers' },
  { name: 'planned', color: 'fbca04', description: 'Planned for a future release' },
  { name: 'fixed', color: '0e8a16', description: 'Fixed in a release' },
  { name: 'wontfix', color: 'cfd3d7', description: 'This will not be worked on' },
  { name: 'duplicate', color: 'cfd3d7', description: 'This issue or pull request already exists' }
];
const AVATAR_COLORS = ['#D3E3FD', '#FEEFC3', '#C4EED0', '#F9DEDC', '#E8DEF8', '#FFE0B2'];

function issueState(issue) {
  if (issue?.state === 'closed' || issue?.state === 'open') return issue.state;
  if (issue?.state) return issue.state === 'open' ? 'open' : 'closed';
  return issue?.status && issue.status !== 'open' ? 'closed' : 'open';
}
function issueNumber(issue) {
  const n = Number(issue?.number);
  if (Number.isFinite(n) && n > 0) return n;
  const m = String(issue?.id || '').match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : (issue?.id || '?');
}
function issueLabels(issue) {
  return Array.isArray(issue?.labels) ? issue.labels.filter((l) => typeof l === 'string') : [];
}
function issueComments(issue) {
  return Array.isArray(issue?.comments) ? issue.comments : [];
}
function labelCatalog() {
  const ls = state.data?.labels;
  return Array.isArray(ls) && ls.length ? ls : DEFAULT_LABELS;
}
function labelMeta(name) {
  return labelCatalog().find((l) => l.name === name) || { name, color: 'cfd3d7', description: '' };
}
function safeLabelColor(color) {
  const hex = String(color || '').replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : 'cfd3d7';
}
function labelTextColor(hex) {
  const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#1B1D21' : '#FFFFFF';
}
function labelPillHtml(name) {
  const hex = safeLabelColor(labelMeta(name).color);
  return `<span class="gh-label" style="background:#${hex};color:${labelTextColor(hex)}">${esc(name)}</span>`;
}
function authorInitials(name) {
  const s = String(name || '匿名').trim() || '匿名';
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length >= 2 && /^[\x00-\x7F]+$/.test(words[0])) return (words[0][0] + words[1][0]).toUpperCase();
  return Array.from(s.replace(/\s+/g, '')).slice(0, 2).join('') || '?';
}
function avatarHtml(name) {
  const s = String(name || '匿名').trim() || '匿名';
  let h = 0;
  for (const ch of s) h = (h * 31 + (ch.codePointAt(0) || 0)) >>> 0;
  return `<span class="avatar" style="background:${AVATAR_COLORS[h % AVATAR_COLORS.length]}" aria-hidden="true">${esc(authorInitials(s))}</span>`;
}

function issueMatches(issue) {
  const f = state.issueFilter;
  if (issueState(issue) !== f.state) return false;
  if (f.label !== 'all' && !issueLabels(issue).includes(f.label)) return false;
  const q = String(f.q || '').trim().toLowerCase();
  if (q && !(`${issue.title || ''}\n${issue.body || ''}`.toLowerCase().includes(q))) return false;
  return true;
}
function issueTime(iso) {
  const t = new Date(iso || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}
function sortIssueList(list) {
  const sort = state.issueFilter.sort;
  const arr = list.slice();
  if (sort === 'oldest') arr.sort((a, b) => issueTime(a.createdAt) - issueTime(b.createdAt));
  else if (sort === 'comments') arr.sort((a, b) => (issueComments(b).length - issueComments(a).length) || (issueTime(b.createdAt) - issueTime(a.createdAt)));
  else if (sort === 'updated') arr.sort((a, b) => issueTime(b.updatedAt || b.createdAt) - issueTime(a.updatedAt || a.createdAt));
  else arr.sort((a, b) => issueTime(b.createdAt) - issueTime(a.createdAt));
  return arr;
}
function filteredIssues() {
  return sortIssueList((state.data?.issues || []).filter(issueMatches));
}
function issueRowHtml(issue) {
  const st = issueState(issue);
  const labels = issueLabels(issue);
  const commentCount = issueComments(issue).length;
  const num = issueNumber(issue);
  const created = issue.createdAt || '';
  return `
  <article class="issue-row state-${esc(st)}" data-issue-id="${esc(issue.id)}" tabindex="0" role="button" aria-label="查看 #${esc(num)}：${esc(issue.title)}">
    <span class="issue-state" aria-hidden="true">${st === 'open' ? IC.issueOpen : IC.issueClosed}</span>
    <div class="issue-row-main">
      <div class="issue-row-title">
        <h3>${esc(issue.title)}</h3>
        ${labels.map(labelPillHtml).join('')}
      </div>
      <p class="issue-row-meta">#${esc(num)} · ${esc(issue.author || '匿名')} 创建于 <time datetime="${esc(created)}">${timeAgo(created)}</time> · ${commentCount} 条评论</p>
    </div>
  </article>`;
}
function issueResultText() {
  return `共 ${filteredIssues().length} 个 issue`;
}
function issueListHtml() {
  const f = state.issueFilter;
  const list = filteredIssues();
  if (list.length) return list.map(issueRowHtml).join('');
  if (f.label !== 'all' || String(f.q || '').trim()) {
    return `<div class="issue-empty"><strong>没有符合条件的 issue</strong><p>换个关键词或标签试试。</p><button type="button" class="btn btn-outline" data-clear-issue-filters>清除筛选</button></div>`;
  }
  return `<div class="issue-empty"><strong>这里还没有 ${f.state === 'closed' ? '已关闭' : '打开'} 的 issue</strong><p>${f.state === 'closed' ? '关闭的 issue 会出现在这里。' : '发现 bug 或者有想法？来做第一条。'}</p>${f.state === 'open' ? '<button type="button" class="btn btn-primary" data-action="new-issue">＋ 新建 issue</button>' : ''}</div>`;
}
function refreshIssueList() {
  const listEl = $('#issue-list');
  if (!listEl) return;
  listEl.innerHTML = issueListHtml();
  const count = $('#issue-result-count');
  if (count) count.textContent = issueResultText();
}

function viewIssues() {
  const f = state.issueFilter;
  const counts = state.data?.issueCounts || { all: 0, open: 0, closed: 0 };
  const labels = labelCatalog();
  const stateTabs = [['open', 'Open'], ['closed', 'Closed']];
  return `
  <section class="container issues-hero">
    <div class="issues-head">
      <div>
        <span class="pill">FEEDBACK · ISSUES</span>
        <h1>Issues</h1>
        <p>发现 bug、想提建议，或者只是想问个问题？按状态浏览、用标签筛选，点开任意一条看详情和评论。</p>
      </div>
      <button type="button" class="btn btn-primary btn-xl" data-action="new-issue">＋ 新建 issue</button>
    </div>
  </section>

  <section class="container issues-board-section">
    <div class="issues-board">
      <div class="issues-board-head">
        <div class="issue-tabs" role="tablist" aria-label="Issue 状态">
          ${stateTabs.map(([k, text]) => `
            <button type="button" role="tab" aria-selected="${f.state === k}" class="issue-tab state-${k} ${f.state === k ? 'is-active' : ''}" data-issue-state="${k}">
              ${k === 'open' ? IC.issueOpen : IC.issueClosed}<span>${text}</span><span class="issue-tab-count">${Number(counts[k]) || 0}</span>
            </button>`).join('')}
        </div>
        <form class="issue-search" id="issue-search-form" role="search">
          <label class="sr-only" for="issue-search">搜索 issue</label>
          ${IC.search}
          <input id="issue-search" type="search" placeholder="搜索标题或正文…" value="${esc(f.q || '')}" autocomplete="off">
        </form>
      </div>
      <div class="issues-board-tools">
        <div class="label-filter-row" aria-label="按标签筛选">
          <span class="tools-label">Labels</span>
          <button type="button" class="label-chip ${f.label === 'all' ? 'is-active' : ''}" data-filter-label="all">全部</button>
          ${labels.map((l) => `<button type="button" class="label-chip ${f.label === l.name ? 'is-active' : ''}" data-filter-label="${esc(l.name)}" title="${esc(l.description || '')}"><span class="label-chip-dot" style="--label-color:#${safeLabelColor(l.color)}"></span>${esc(l.name)}</button>`).join('')}
        </div>
        <label class="issue-sort">
          <span class="tools-label">Sort</span>
          <select id="issue-sort" aria-label="排序">
            ${ISSUE_SORTS.map(([v, t]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="issue-list-meta"><span id="issue-result-count">${esc(issueResultText())}</span></div>
      <div class="issue-list" id="issue-list">${issueListHtml()}</div>
    </div>
  </section>`;
}

function viewNotFound() {
  return `<section class="container section"><div class="issue-empty"><strong>404</strong><p>这个页面不存在。</p><p style="margin-top:12px"><a class="btn btn-primary" href="/" data-link>回到首页</a></p></div></section>`;
}

/* ------------------------------------------------------------------------- */
/* dialog plumbing                                                           */
/* ------------------------------------------------------------------------- */
function openDialog(mode, html) {
  state.dialog = mode;
  dialog.innerHTML = html;
  if (!dialog.open) dialog.showModal();
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

function bindDialog() {
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    const was = state.dialog;
    state.dialog = null;
    state.activeIssueId = null;
    if (was === 'connect' && !state.link) state.conn = { status: 'idle', step: 0 };
  });
}

/* ------------------------------------------------------------------------- */
/* connect flow                                                              */
/* ------------------------------------------------------------------------- */
function connStepsHtml(step) {
  return `<ol class="conn-steps">${CONN_STEPS.map((label, i) => `
    <li class="conn-step ${i < step ? 'is-done' : ''} ${i === step ? 'is-active' : ''}">
      <span class="cs-mark" aria-hidden="true">${i < step ? '✓' : ''}</span>${esc(label)}
    </li>`).join('')}</ol>`;
}

function deviceCardHtml(info) {
  const total = Number(info.storageTotal) || 0;
  const free = Number(info.storageFree) || 0;
  const usedPct = total ? Math.max(0, Math.min(100, Math.round((total - free) / total * 100))) : 0;
  return `
  <div class="device-card">
    <div><h4>${esc(info.name || 'TI-Nspire')}</h4><div class="dev-sub">OS ${esc(info.os || '?')} · ${esc(info.model || '')}</div></div>
    <div class="device-meta">
      <span>可用 <strong>${fmtBytes(free)}</strong></span>
      <span>电量 <strong>${info.battery ?? '?'}%</strong></span>
    </div>
    <div class="storage-bar" aria-hidden="true"><span style="width:${usedPct}%"></span></div>
  </div>`;
}

function connectDialogHtml() {
  const c = state.conn || { status: 'idle', step: 0 };
  let body = '';

  if (c.status === 'unsupported') {
    body = `<div class="conn-error">这个浏览器不支持 WebUSB。请换电脑版 Chrome 或 Edge 打开本页。</div>
      <div class="dialog-actions"><button type="button" class="btn btn-primary" data-close-dialog>知道了</button></div>`;
  } else if (c.status === 'connecting') {
    const step = Number(c.step) || 0;
    const sub = step === 0 ? '在弹出的窗口里选中 TI-Nspire，然后点「连接」。' : '正在和计算器建立连接，请稍等…';
    body = `<div class="conn-hero"><div class="conn-radar is-busy">${IC.plug}</div><div><h3>正在连接…</h3><p>${sub}</p></div></div>
      ${connStepsHtml(step)}
      <p class="conn-note">没有看到弹窗？它可能被浏览器窗口挡住了。连接期间不要拔线。</p>
      <div class="dialog-actions"><button type="button" class="btn btn-ghost" data-close-dialog>取消</button></div>`;
  } else if (c.status === 'connected' && state.link) {
    const latest = latestFor('tidebreak');
    body = `<div class="conn-hero"><div class="conn-radar is-ok">${IC.check}</div><div><h3>已连接</h3><p>计算器已就绪，可以开始安装了。</p></div></div>
      ${deviceCardHtml(state.device || {})}
      <div class="dialog-actions">
        ${latest ? `<button type="button" class="btn btn-primary btn-lg" data-install="${esc(latest.id)}">${IC.plug} 安装最新版 ${esc(latest.version)}</button>` : ''}
        <button type="button" class="btn btn-outline" data-conn-action="disconnect">断开连接</button>
        <button type="button" class="btn btn-ghost" data-close-dialog>关闭</button>
      </div>`;
  } else if (c.status === 'error') {
    body = `<div class="conn-hero"><div class="conn-radar is-error">${IC.close}</div><div><h3>没连上</h3><p>检查一下 USB 线和计算器，再试一次。</p></div></div>
      <div class="conn-error">${esc(c.message || '连接失败')}</div>
      <div class="dialog-actions"><button type="button" class="btn btn-primary btn-lg" data-conn-action="start">${IC.plug} 重试</button><button type="button" class="btn btn-ghost" data-close-dialog>关闭</button></div>
      <p class="conn-note">想先看看步骤？<a href="/guide" data-link>打开图文安装指南 →</a></p>`;
  } else {
    body = `<div class="conn-hero"><div class="conn-radar">${IC.plug}</div><div><h3>插上线，然后开始</h3><p>用 USB 线把 TI-Nspire CX II 接到电脑，按 ON 唤醒它。</p></div></div>
      ${connStepsHtml(-1)}
      <div class="dialog-actions"><button type="button" class="btn btn-primary btn-lg" data-conn-action="start">${IC.plug} 选择计算器</button><a class="btn btn-ghost" href="/guide" data-link>查看图文教程 ${IC.arrow}</a></div>
      <p class="conn-note">只支持电脑版 Chrome / Edge。弹窗里选 <strong>TI-Nspire…</strong> 再点「连接」。<br>看到「nspireconnect.ti.com」也不要慌：那是官方页面；这里会显示本站域名。</p>`;
  }

  return `<div class="dialog-inner">
    <div class="dialog-head"><span class="pill">DEVICE · WEBUSB</span><button type="button" class="dialog-close" data-close-dialog aria-label="关闭">${IC.close}</button></div>
    <h2 class="dialog-title" id="dialog-title">连接计算器</h2>
    <p class="dialog-lead">浏览器会直接和 USB 设备通信。文件不上传服务器，也不会经过任何第三方。</p>
    ${body}
  </div>`;
}

function renderConnectDialog() {
  if (state.dialog !== 'connect') return;
  dialog.innerHTML = connectDialogHtml();
}

function openConnectDialog() {
  if (state.link) {
    state.conn = { status: 'connected', step: 4 };
  } else if (state.conn?.status === 'connecting') {
    // keep current progress
  } else {
    state.conn = { status: 'idle', step: 0 };
  }
  state.dialog = 'connect';
  dialog.innerHTML = connectDialogHtml();
  if (!dialog.open) dialog.showModal();
}

function friendlyConnectError(err) {
  const code = err?.code || '';
  if (code === 'NO_WEBUSB') return '这个浏览器不支持 WebUSB。请用电脑版 Chrome 或 Edge。';
  if (code === 'NO_DEVICE_SELECTED') return '你取消了设备选择。再点一次「连接计算器」可以重试。';
  if (code === 'NOT_NSPIRE') return '选中的设备不是 TI-Nspire。请重新选择型号为 TI-Nspire 的设备。';
  if (code === 'OPEN_FAILED') {
    if (err.step === 'claim' && err.cause?.name === 'NetworkError') return '计算器被其他程序占用了。关闭 TI 的传输软件、其他连着计算器的标签页，拔插 USB 后再试。';
    if (err.step === 'claim') return '无法占用计算器的 USB 接口。关闭其他占用它的程序，拔插 USB 后重试。';
    return `打开计算器失败：${err.message || '未知错误'}`;
  }
  if (code === 'TIMEOUT') return '计算器没有回应。检查 USB 线是否插紧，按 ON 唤醒计算器后重试。';
  if (code === 'DISCONNECTED') return '计算器断开了。重新插好 USB 线再试。';
  if (code === 'BUSY' || code === 'NACK' || code === 'PROTOCOL') return '和计算器的通信出错了。拔插 USB 线，刷新页面后再试。';
  return err?.message || '连接失败，请重试。';
}

async function startConnect() {
  if (!('usb' in navigator)) {
    state.conn = { status: 'unsupported' };
    state.dialog = 'connect';
    dialog.innerHTML = connectDialogHtml();
    if (!dialog.open) dialog.showModal();
    return;
  }
  if (state.link) {
    state.conn = { status: 'connected', step: 4 };
    state.dialog = 'connect';
    dialog.innerHTML = connectDialogHtml();
    if (!dialog.open) dialog.showModal();
    return;
  }
  const attempt = ++state.connectAttempt;
  state.conn = { status: 'connecting', step: 0 };
  state.dialog = 'connect';
  dialog.innerHTML = connectDialogHtml();
  if (!dialog.open) dialog.showModal();

  const setStep = (n) => {
    if (attempt !== state.connectAttempt) return;
    state.conn.step = n;
    renderConnectDialog();
  };

  try {
    let link;
    const known = (await NspireLink.granted())[0];
    if (known) {
      link = NspireLink.fromDevice(known);
    } else {
      link = await NspireLink.request();
    }
    if (attempt !== state.connectAttempt) return;

    setStep(1);
    try {
      await link.open();
    } catch (e) {
      if (e?.code === 'OPEN_FAILED' && ['reset', 'claim'].includes(e.step)) {
        await sleep(1500);
        const again = (await NspireLink.granted())[0];
        if (!again) throw e;
        link = NspireLink.fromDevice(again, { reset: false });
        await link.open();
      } else throw e;
    }
    if (attempt !== state.connectAttempt) return;

    setStep(2);
    await link.ready();
    if (attempt !== state.connectAttempt) return;

    setStep(3);
    const info = await link.info();
    if (attempt !== state.connectAttempt) { try { await link.close(); } catch { /* ignore */ } return; }

    state.link = link;
    state.device = info;
    try { state.calcFiles = await link.list('/'); } catch { state.calcFiles = []; }
    state.conn = { status: 'connected', step: 4 };
    updateHeaderState();
    renderConnectDialog();
    toast(`已连接 ${info.name} · OS ${info.os}`);

    if (state.route.name === 'project' || state.route.name === 'home') {
      refreshRouteInPlace();
    }
    if (state.pendingInstall) {
      const id = state.pendingInstall;
      state.pendingInstall = null;
      setTimeout(() => startInstall(id), 650);
    }
  } catch (err) {
    if (attempt !== state.connectAttempt) return;
    state.conn = { status: 'error', message: friendlyConnectError(err), code: err?.code || '' };
    renderConnectDialog();
    if (err?.code && LINK_LOST.includes(err.code)) {
      state.link = null; state.device = null; state.calcFiles = [];
      updateHeaderState();
    }
  }
}

async function disconnectDevice() {
  const l = state.link;
  state.link = null; state.device = null; state.calcFiles = [];
  try { await l?.close(); } catch { /* ignore */ }
  state.conn = { status: 'idle', step: 0 };
  updateHeaderState();
  closeDialog();
  refreshRouteInPlace();
  toast('已断开连接');
}

function setupUsbEvents() {
  if (!('usb' in navigator)) return;
  navigator.usb.addEventListener('disconnect', (e) => {
    if (!state.link || e.device !== state.link.device) return;
    state.link = null; state.device = null; state.calcFiles = [];
    updateHeaderState();
    toast('计算器已断开');
    if (state.dialog === 'connect') {
      state.conn = { status: 'idle', step: 0 };
      renderConnectDialog();
    }
    if (state.route.name === 'project' || state.route.name === 'home') refreshRouteInPlace();
  });
}

function refreshRouteInPlace() {
  if (!state.data) return;
  const y = window.scrollY;
  renderRoute({ scroll: false, animate: false });
  window.scrollTo(0, y);
}

/* ------------------------------------------------------------------------- */
/* install flow                                                              */
/* ------------------------------------------------------------------------- */
const INSTALL_BUSY = ['preflight', 'fetching', 'writing', 'verifying'];

function installStatusText(status) {
  return {
    preflight: '正在检查设备型号、空间和电量…',
    'confirm-overwrite': '等待确认是否覆盖同名文件',
    fetching: '正在获取安装包…',
    writing: '正在写入计算器…',
    verifying: '正在校验…',
    done: '安装完成',
    error: '安装失败'
  }[status] || '';
}

function installConfirmHtml(ins, rel) {
  const ex = ins.existing || {};
  return `<div class="dialog-inner">
    <div class="dialog-head"><span class="pill">INSTALL · CHECK</span><button type="button" class="dialog-close" data-close-dialog aria-label="关闭">${IC.close}</button></div>
    <div class="install-confirm">
      <div class="install-confirm-icon" aria-hidden="true">${IC.shield}</div>
      <h3 class="dialog-title" id="dialog-title">计算器上已有同名文件</h3>
      <p class="dialog-lead">「${esc(rel.file)}」已经存在，但大小和这次要安装的版本不同。继续会覆盖计算器上的原文件，此操作不可撤销。</p>
    </div>
    <dl class="confirm-grid">
      <div><dt>文件名</dt><dd>${esc(rel.file)}</dd></div>
      <div><dt>计算器上的文件</dt><dd>${fmtBytes(ex.size)}</dd></div>
      <div><dt>这次要安装的文件</dt><dd>${fmtBytes(rel.size)}</dd></div>
    </dl>
    <p class="conn-note">尚未向计算器写入任何数据。选择「覆盖并安装」后才会开始下载和写入。</p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-primary btn-lg" data-install-confirm="${esc(ins.releaseId)}">${IC.plug} 覆盖并安装</button>
      <button type="button" class="btn btn-ghost" data-close-dialog>取消</button>
    </div>
  </div>`;
}

function installDialogHtml() {
  const ins = state.install;
  if (!ins) return '';
  const rel = releaseById(ins.releaseId);
  if (ins.status === 'confirm-overwrite' && rel) return installConfirmHtml(ins, rel);
  const total = Number(ins.total) || rel?.size || 1;
  const loaded = Number(ins.loaded) || 0;
  const pct = Math.max(0, Math.min(100, Math.round(loaded / total * 100)));
  const status = ins.status;
  const done = status === 'done';
  const busy = INSTALL_BUSY.includes(status);
  const preflight = status === 'preflight';
  const statusText = installStatusText(status);
  const heading = done ? '安装完成' : status === 'error' ? '安装没有完成' : `正在安装 ${rel?.title || 'Tidebreak'}`;
  const pctShow = (status === 'fetching' || preflight) ? 0 : pct;

  return `<div class="dialog-inner">
    <div class="dialog-head"><span class="pill">INSTALL · WEBUSB</span><button type="button" class="dialog-close" data-close-dialog aria-label="关闭">${IC.close}</button></div>
    <div class="install-top">
      <div class="install-ring ${done ? 'is-done' : ''} ${preflight ? 'is-preflight' : ''}" id="install-ring" style="--p:${pctShow}"><span id="install-pct">${preflight ? '…' : pctShow + '%'}</span></div>
      <div>
        <h3 class="dialog-title" id="dialog-title">${esc(heading)}</h3>
        <p>${esc(rel?.file || '')} · ${esc(rel?.version ? 'Tidebreak ' + rel.version : '')} · ${fmtBytes(rel?.size || total)}</p>
      </div>
    </div>
    <div class="install-progress ${busy ? 'is-busy' : ''}" id="install-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pctShow}"><span style="width:${pctShow}%"></span></div>
    <div class="install-meta"><span id="install-status">${esc(statusText)}</span><span id="install-count">${preflight ? '正在读取设备信息' : `${fmtBytes(loaded)} / ${fmtBytes(total)}`}</span></div>
    ${done ? `<div class="install-ok"><strong>已经写进计算器。</strong><br>在计算器上按 <strong>Home</strong> → 我的文档 → 选择 <code>${esc(rel?.file || '')}</code> → <strong>Enter</strong> 打开。存档不会被这次安装覆盖。</div>` : ''}
    ${status === 'error' ? `<div class="install-err">${esc(ins.error || '安装失败')}</div>` : ''}
    ${status === 'writing' ? `<p class="conn-note">正在通过 USB 写入，请保持计算器开机并不要拔线。</p>` : ''}
    ${preflight ? `<p class="conn-note">正在确认设备是 TI-Nspire CX II，并检查剩余空间和电量。还没有写入任何数据。</p>` : ''}
    <div class="dialog-actions">
      ${done ? `<button type="button" class="btn btn-primary btn-lg" data-close-dialog>完成</button><a class="btn btn-ghost" href="/guide" data-link>在计算器上打开的步骤 ${IC.arrow}</a>` : ''}
      ${status === 'error' ? `<button type="button" class="btn btn-primary" data-install="${esc(ins.releaseId)}">${IC.plug} 重试</button><button type="button" class="btn btn-ghost" data-close-dialog>关闭</button>` : ''}
      ${busy ? `<button type="button" class="btn btn-ghost" data-close-dialog>在后台继续</button>` : ''}
    </div>
  </div>`;
}

function renderInstallDialog() {
  if (state.dialog !== 'install' || !state.install) return;
  dialog.innerHTML = installDialogHtml();
}

function presentInstallDialog() {
  state.dialog = 'install';
  dialog.innerHTML = installDialogHtml();
  if (!dialog.open) dialog.showModal();
}

function updateInstallProgress() {
  const ins = state.install;
  if (!ins || state.dialog !== 'install') return;
  const total = Number(ins.total) || 1;
  const loaded = Number(ins.loaded) || 0;
  const pct = Math.max(0, Math.min(100, Math.round(loaded / total * 100)));
  const ring = document.getElementById('install-ring');
  const pctEl = document.getElementById('install-pct');
  const bar = document.getElementById('install-bar');
  const count = document.getElementById('install-count');
  if (ring) ring.style.setProperty('--p', String(pct));
  if (pctEl) pctEl.textContent = pct + '%';
  if (bar) { bar.setAttribute('aria-valuenow', String(pct)); const s = bar.querySelector('span'); if (s) s.style.width = pct + '%'; }
  if (count) count.textContent = `${fmtBytes(loaded)} / ${fmtBytes(total)}`;
}

let lastProgressPaint = 0;
function paintInstallProgress() {
  const now = performance.now();
  if (now - lastProgressPaint < 60) return;
  lastProgressPaint = now;
  updateInstallProgress();
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function startInstall(releaseId, { confirmed = false } = {}) {
  const rel = releaseById(releaseId);
  if (!rel) return;
  if (!state.link) {
    state.pendingInstall = releaseId;
    openConnectDialog();
    return;
  }
  if (state.install && INSTALL_BUSY.includes(state.install.status)) {
    toast('安装正在进行中，请稍候…');
    return;
  }

  state.install = { releaseId, status: 'preflight', loaded: 0, total: rel.size, error: null, existing: null, info: null };
  presentInstallDialog();

  const stale = () => state.install?.releaseId !== releaseId;
  try {
    // Always re-read the device before writing: model, free space, battery and
    // any existing file may have changed since the connection was established.
    const info = await state.link.info();
    if (stale()) return;
    state.device = info;
    state.install.info = info;
    updateHeaderState();

    if (!info.cx2) {
      throw new Error(`Tidebreak 需要 TI-Nspire CX II / CX II CAS，当前连接的是 ${info.name || '不支持的设备'}；未写入任何数据。`);
    }

    const existing = await state.link.attr('/' + rel.file);
    if (stale()) return;
    state.install.existing = existing || null;
    const existingFile = existing && !existing.dir ? existing : null;
    const effectiveFree = (Number(info.storageFree) || 0) + (existingFile ? (Number(existingFile.size) || 0) : 0);
    const need = rel.size + 64 * 1024;
    if (need > effectiveFree) {
      throw new Error(`空间不足：需要约 ${fmtBytes(need)}（安装包 ${fmtBytes(rel.size)} + 64 KB 余量），可用约 ${fmtBytes(effectiveFree)}。未向计算器写入任何数据。请先删除一些文件或换版本。`);
    }
    if (Number(info.battery) > 0 && Number(info.battery) < 10 && !info.charging) {
      throw new Error(`电量不足：当前电量 ${info.battery}%，且没有在充电。请先给计算器充电（至少 10%）后再安装。未向计算器写入任何数据。`);
    }
    if (!confirmed && existingFile && Number(existingFile.size) !== rel.size) {
      state.install.status = 'confirm-overwrite';
      presentInstallDialog();
      return;
    }

    state.install.status = 'fetching';
    state.install.loaded = 0;
    state.install.total = rel.size;
    renderInstallDialog();

    const res = await fetch(api(`/api/releases/${encodeURIComponent(releaseId)}/download`), { cache: 'no-store' });
    if (!res.ok) throw new Error(`下载安装包失败：HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (stale()) return;
    if (buf.length !== rel.size) {
      throw new Error(`安装包大小不符：应为 ${rel.size} 字节，实际收到 ${buf.length} 字节。未向计算器写入任何数据。请重试。`);
    }
    if (globalThis.crypto?.subtle && rel.sha256) {
      const hex = await sha256Hex(buf);
      if (stale()) return;
      if (hex.toLowerCase() !== String(rel.sha256).toLowerCase()) {
        throw new Error('安装包校验失败：SHA-256 不匹配。未向计算器写入任何数据。请重试或换一个版本。');
      }
    }

    state.install.status = 'writing';
    state.install.total = buf.length;
    renderInstallDialog();

    await state.link.put('/' + rel.file, buf, {
      onProgress: (sent, total) => {
        if (state.install?.releaseId !== releaseId) return;
        state.install.loaded = sent;
        state.install.total = total;
        paintInstallProgress();
      }
    });

    if (stale()) return;
    state.install.status = 'verifying';
    state.install.loaded = rel.size;
    renderInstallDialog();
    const attr = await state.link.attr('/' + rel.file);
    if (!attr || attr.size !== rel.size) throw new Error('写入后的文件大小不匹配，请重试。');

    state.install.status = 'done';
    state.install.loaded = rel.size;
    state.install.total = rel.size;
    try { state.calcFiles = await state.link.list('/'); } catch { /* keep */ }
    renderInstallDialog();
    spawnConfetti();
    updateHeaderState();
    if (state.route.name === 'project' || state.route.name === 'home') refreshRouteInPlace();
    toast(`安装完成：${rel.file}`);
  } catch (err) {
    if (stale()) return;
    state.install.status = 'error';
    state.install.error = err?.code === 'DISCONNECTED' ? '计算器断开了。重新连接后再试。'
      : err?.code === 'TIMEOUT' ? '计算器没有回应。检查 USB 线后重试。'
      : (err?.message || '安装失败，请重试。');
    if (err?.code && LINK_LOST.includes(err.code)) {
      state.link = null; state.device = null; state.calcFiles = [];
      updateHeaderState();
    }
    const visible = dialog.open && state.dialog === 'install';
    renderInstallDialog();
    if (!visible) toast(state.install.error || '安装失败');
  }
}

function spawnConfetti() {
  if (prefersReducedMotion()) return;
  const inner = dialog.querySelector('.dialog-inner');
  if (!inner) return;
  const layer = document.createElement('div');
  layer.className = 'confetti-layer';
  layer.setAttribute('aria-hidden', 'true');
  const colors = ['#4285F4', '#EA4335', '#FBBC04', '#34A853', '#8E6FD8'];
  for (let i = 0; i < 28; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    c.style.left = `${Math.random() * 100}%`;
    c.style.top = '-20px';
    c.style.background = colors[i % colors.length];
    c.style.animationDelay = `${Math.random() * .35}s`;
    c.style.animationDuration = `${1.05 + Math.random() * .6}s`;
    layer.appendChild(c);
  }
  inner.appendChild(layer);
  setTimeout(() => layer.remove(), 2400);
}

/* ------------------------------------------------------------------------- */
/* issues: dialogs + submit                                                  */
/* ------------------------------------------------------------------------- */
function openNewIssue() {
  const projects = state.data?.projects || [];
  const versions = (state.data?.releases || []).filter((r) => r.slug === projects[0]?.slug);
  const html = `<div class="dialog-inner">
    <div class="dialog-head"><span class="pill">NEW ISSUE</span><button type="button" class="dialog-close" data-close-dialog aria-label="关闭">${IC.close}</button></div>
    <h2 class="dialog-title" id="dialog-title">新建 issue</h2>
    <p class="dialog-lead">选一个类型，写清楚发生了什么。提交后会立刻出现在 issue 列表里。</p>
    <form id="issue-form" novalidate>
      <div class="field"><label for="issue-title">标题</label><input id="issue-title" name="title" maxlength="120" placeholder="一句话说清楚" autocomplete="off"></div>
      <div class="field"><label for="issue-body">详细描述</label><textarea id="issue-body" name="body" maxlength="8000" placeholder="发生了什么？在哪个版本？怎么复现？"></textarea></div>
      <div class="field-row">
        <div class="field"><label for="issue-project">项目</label><select id="issue-project" name="project">${projects.map((p) => `<option value="${esc(p.slug)}">${esc(p.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="issue-version">版本（可选）</label><select id="issue-version" name="version"><option value="">不确定 / 不适用</option>${versions.map((r) => `<option value="${esc(r.version)}">${esc(r.version)}${r.latest ? ' · 最新' : ''}</option>`).join('')}</select></div>
      </div>
      <div class="field">
        <label>类型</label>
        <div class="seg" role="radiogroup" aria-label="反馈类型">
          <label><input type="radio" name="type" value="bug" required><span>Bug</span></label>
          <label><input type="radio" name="type" value="suggestion" checked><span>建议</span></label>
          <label><input type="radio" name="type" value="question"><span>问题</span></label>
          <label><input type="radio" name="type" value="other"><span>其他</span></label>
        </div>
        <span class="field-hint">提交后会自动带上对应标签：Bug → bug，建议 → enhancement，问题 → question。</span>
      </div>
      <div class="field-row">
        <div class="field"><label for="issue-author">称呼（可选）</label><input id="issue-author" name="author" maxlength="40" placeholder="匿名" autocomplete="nickname"></div>
        <div class="field"><label for="issue-contact">联系方式（可选）</label><input id="issue-contact" name="contact" maxlength="120" placeholder="邮箱 / 微信 / QQ" autocomplete="off"></div>
      </div>
      <div class="field"><label for="issue-device">设备 / 系统（可选）</label><input id="issue-device" name="device" maxlength="60" placeholder="例如 TI-Nspire CX II · OS 6.4.0.74" autocomplete="off"></div>
      <div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
      <div class="form-error" id="issue-form-error" hidden></div>
      <div class="form-foot"><span class="note">提交后会立刻出现在 issue 列表里。</span><button type="submit" class="btn btn-primary btn-lg" id="issue-submit">提交反馈</button></div>
    </form>
  </div>`;
  state.dialog = 'issue-new';
  dialog.innerHTML = html;
  if (!dialog.open) dialog.showModal();
  setTimeout(() => $('#issue-title')?.focus(), 60);
}

async function submitIssue(form) {
  const fd = new FormData(form);
  const payload = {
    project: String(fd.get('project') || 'tidebreak'),
    type: String(fd.get('type') || 'suggestion'),
    title: String(fd.get('title') || '').trim(),
    body: String(fd.get('body') || '').trim(),
    author: String(fd.get('author') || '').trim(),
    contact: String(fd.get('contact') || '').trim(),
    version: String(fd.get('version') || '').trim(),
    device: String(fd.get('device') || '').trim(),
    website: String(fd.get('website') || '')
  };
  const errBox = $('#issue-form-error');
  const btn = $('#issue-submit');
  const fail = (msg) => { errBox.textContent = msg; errBox.hidden = false; errBox.scrollIntoView({ block: 'nearest' }); };
  if (payload.title.length < 2) return fail('标题至少需要 2 个字符。');
  if (payload.body.length < 3) return fail('请写一点详细描述（至少 3 个字符）。');
  errBox.hidden = true;
  btn.disabled = true;
  const oldText = btn.textContent;
  btn.textContent = '提交中…';
  try {
    const res = await fetch(api('/api/issues'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `提交失败（HTTP ${res.status}）`);
    state.data.issues.unshift(data);
    state.data.issueCounts.all++;
    state.data.issueCounts[data.state || 'open'] = (state.data.issueCounts[data.state || 'open'] || 0) + 1;
    // Show the issue we just created: back to the open tab, no search/label filter.
    state.issueFilter.state = 'open';
    state.issueFilter.label = 'all';
    state.issueFilter.q = '';
    updateHeaderState();
    dialog.close();
    toast(`已收到反馈 ${data.id}，谢谢你！`);
    renderRoute({ scroll: false, animate: false });
  } catch (err) {
    fail(err.message || '提交失败，请稍后再试。');
  } finally {
    btn.disabled = false;
    btn.textContent = oldText;
  }
}

function commentHtml(comment) {
  const maintainer = comment?.role === 'maintainer';
  const author = comment?.author || '匿名';
  return `<li class="comment-item ${maintainer ? 'is-maintainer' : ''}">
    ${avatarHtml(author)}
    <div class="comment-bubble">
      <div class="comment-head">
        <strong>${esc(author)}</strong>
        ${maintainer ? '<span class="maintainer-badge">维护者</span>' : ''}
        <span>${timeAgo(comment?.createdAt)}</span>
      </div>
      <div class="comment-body md-body">${mdToHtml(comment?.body || '')}</div>
    </div>
  </li>`;
}

function issueDetailHtml(issue) {
  const st = issueState(issue);
  const labels = issueLabels(issue);
  const comments = issueComments(issue);
  const num = issueNumber(issue);
  const author = issue.author || '匿名';
  const facts = [
    issue.version ? `<span class="issue-fact">版本 <strong>${esc(issue.version)}</strong></span>` : '',
    issue.device ? `<span class="issue-fact">${IC.cpu} ${esc(issue.device)}</span>` : ''
  ].filter(Boolean).join('');
  return `<div class="dialog-inner issue-detail">
    <div class="dialog-head"><span class="pill">ISSUE · #${esc(num)}</span><button type="button" class="dialog-close" data-close-dialog aria-label="关闭">${IC.close}</button></div>
    <div class="issue-detail-head">
      <h2 class="issue-detail-title" id="dialog-title">${esc(issue.title)}</h2>
      <div class="issue-detail-sub">
        <span class="state-badge state-${esc(st)}">${st === 'open' ? IC.issueOpen : IC.issueClosed}${st === 'open' ? 'Open' : 'Closed'}</span>
        <span class="issue-detail-number">#${esc(num)}</span>
        <span>${esc(author)} 创建于 <time datetime="${esc(issue.createdAt || '')}">${timeAgo(issue.createdAt)}</time></span>
        <span>· ${comments.length} 条评论</span>
      </div>
      ${labels.length ? `<div class="issue-detail-labels">${labels.map(labelPillHtml).join('')}</div>` : ''}
    </div>
    <article class="post-card">
      ${avatarHtml(author)}
      <div class="post-main">
        <div class="post-head"><strong>${esc(author)}</strong><span>创建于 ${timeAgo(issue.createdAt)}</span></div>
        <div class="post-body md-body">${mdToHtml(issue.body) || '<p>（没有正文）</p>'}</div>
        ${facts ? `<div class="issue-facts">${facts}</div>` : ''}
      </div>
    </article>
    <div class="issue-comments-head">${comments.length ? `${comments.length} 条评论` : '还没有评论'}</div>
    ${comments.length ? `<ol class="comment-timeline">${comments.map(commentHtml).join('')}</ol>` : ''}
    <form id="comment-form" class="comment-composer" novalidate>
      <h4>添加评论</h4>
      <div class="field"><label for="comment-author">称呼（可选）</label><input id="comment-author" name="author" maxlength="40" placeholder="匿名" autocomplete="nickname"></div>
      <div class="field"><label for="comment-body">评论内容</label><textarea id="comment-body" name="body" maxlength="4000" placeholder="补充复现步骤、环境，或者你的想法…"></textarea></div>
      <div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
      <div class="form-error" id="comment-form-error" hidden></div>
      <div class="form-foot"><span class="note">评论会公开显示在这个 issue 里。</span><button type="submit" class="btn btn-primary" id="comment-submit">发表评论</button></div>
    </form>
  </div>`;
}

function renderIssueDetail() {
  if (state.dialog !== 'issue-detail' || !state.activeIssueId) return;
  const issue = state.data?.issues.find((i) => i.id === state.activeIssueId);
  if (!issue) return;
  dialog.innerHTML = issueDetailHtml(issue);
}

function openIssueDetail(id) {
  const issue = state.data.issues.find((i) => i.id === id);
  if (!issue) return;
  state.activeIssueId = id;
  state.dialog = 'issue-detail';
  dialog.innerHTML = issueDetailHtml(issue);
  if (!dialog.open) dialog.showModal();
}

async function submitComment(form) {
  const issueId = state.activeIssueId;
  const issue = state.data?.issues.find((i) => i.id === issueId);
  if (!issue) return;
  const fd = new FormData(form);
  const payload = {
    author: String(fd.get('author') || '').trim(),
    body: String(fd.get('body') || '').trim(),
    website: String(fd.get('website') || '')
  };
  const errBox = $('#comment-form-error');
  const btn = $('#comment-submit');
  const fail = (msg) => { if (errBox) { errBox.textContent = msg; errBox.hidden = false; errBox.scrollIntoView({ block: 'nearest' }); } };
  if (!payload.body) return fail('请先写一点评论内容。');
  if (errBox) errBox.hidden = true;
  if (btn) { btn.disabled = true; btn.textContent = '发表中…'; }
  try {
    const res = await fetch(api(`/api/issues/${encodeURIComponent(issueId)}/comments`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `评论失败（HTTP ${res.status}）`);
    const idx = state.data.issues.findIndex((i) => i.id === issueId);
    if (idx >= 0 && data.issue) state.data.issues[idx] = data.issue;
    if (state.activeIssueId === issueId) {
      renderIssueDetail(); // same dialog stays open; only its content is refreshed
      if (state.route.name === 'issues') refreshIssueList();
      toast('评论已发表');
      requestAnimationFrame(() => {
        const ta = $('#comment-body');
        if (ta) ta.focus();
        dialog.scrollTo({ top: dialog.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      });
    }
  } catch (err) {
    fail(err.message || '评论失败，请稍后再试。');
  } finally {
    if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = '发表评论'; }
  }
}

/* ------------------------------------------------------------------------- */
/* toast                                                                     */
/* ------------------------------------------------------------------------- */
function toast(message) {
  if (!toastStack) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastStack.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 240);
  }, 2600);
}

/* ------------------------------------------------------------------------- */
/* global events                                                             */
/* ------------------------------------------------------------------------- */
let issueSearchTimer = null;

function bindGlobalEvents() {
  document.addEventListener('click', (e) => {
    const seedBtn = e.target.closest('.seed-dot');
    if (seedBtn) { applySeed(seedBtn.dataset.seed); return; }

    const linkEl = e.target.closest('a[data-link]');
    if (linkEl) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      navigate(linkEl.getAttribute('href'));
      return;
    }

    if (e.target.closest('[data-close-dialog]')) { closeDialog(); return; }

    const connAction = e.target.closest('[data-conn-action]');
    if (connAction) {
      const a = connAction.dataset.connAction;
      if (a === 'start') startConnect();
      else if (a === 'disconnect') disconnectDevice();
      return;
    }

    const installEl = e.target.closest('[data-install]');
    if (installEl) { startInstall(installEl.dataset.install); return; }

    const installConfirmEl = e.target.closest('[data-install-confirm]');
    if (installConfirmEl) { startInstall(installConfirmEl.dataset.installConfirm, { confirmed: true }); return; }

    const actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      const a = actionEl.dataset.action;
      if (a === 'connect') openConnectDialog();
      else if (a === 'new-issue') openNewIssue();
      return;
    }

    const stateTab = e.target.closest('[data-issue-state]');
    if (stateTab) {
      state.issueFilter.state = stateTab.dataset.issueState === 'closed' ? 'closed' : 'open';
      renderRoute({ scroll: false, animate: false });
      return;
    }
    const labelBtn = e.target.closest('[data-filter-label]');
    if (labelBtn) {
      state.issueFilter.label = labelBtn.dataset.filterLabel || 'all';
      renderRoute({ scroll: false, animate: false });
      return;
    }
    if (e.target.closest('[data-clear-issue-filters]')) {
      state.issueFilter.label = 'all';
      state.issueFilter.q = '';
      renderRoute({ scroll: false, animate: false });
      return;
    }

    const issueEl = e.target.closest('[data-issue-id]');
    if (issueEl) { openIssueDetail(issueEl.dataset.issueId); return; }
  });

  document.addEventListener('submit', (e) => {
    if (e.target.id === 'issue-form') {
      e.preventDefault();
      submitIssue(e.target);
    } else if (e.target.id === 'comment-form') {
      e.preventDefault();
      submitComment(e.target);
    } else if (e.target.id === 'issue-search-form') {
      e.preventDefault();
      const input = $('#issue-search');
      state.issueFilter.q = input ? input.value : '';
      refreshIssueList();
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'issue-search') {
      state.issueFilter.q = e.target.value;
      clearTimeout(issueSearchTimer);
      issueSearchTimer = setTimeout(refreshIssueList, 140);
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'issue-sort') {
      state.issueFilter.sort = e.target.value;
      refreshIssueList();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest?.('.issue-row[data-issue-id]');
      if (card && e.target === card) {
        e.preventDefault();
        openIssueDetail(card.dataset.issueId);
      }
    }
  });

  window.addEventListener('popstate', () => {
    renderRoute({ scroll: true, animate: true });
  });
}

/* ------------------------------------------------------------------------- */
boot();
