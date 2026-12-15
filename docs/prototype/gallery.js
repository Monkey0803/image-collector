'use strict';
const $ = (selector) => document.querySelector(selector);
const root = document.documentElement;
const system = matchMedia('(prefers-color-scheme: dark)');
const demo = $('#demo'),
  grid = $('#grid'),
  scrollArea = $('#scroll'),
  tools = $('#tools');
const sheet = $('#sheet'),
  preview = $('#preview'),
  footer = $('footer');
const pages = ['page', 'library', 'history', 'tasks', 'settings'];
const prefs = {
  width: '400',
  theme: 'auto',
  lang: 'zh',
  scale: '1',
  layout: 'flow',
  size: 'standard',
  format: 'files',
  fail: 'off',
};
const favorites = new Set(),
  jobs = [],
  historyItems = [];
const browsing = () => ({ selected: new Set(), filter: 'all', shape: 'all', query: '', top: 0 });
const views = { page: browsing(), library: browsing() };
let view = 'page',
  visible = [],
  active = null,
  feedback = null,
  current,
  zoom,
  noticeTimer;
const t = (zh, en) => (prefs.lang === 'zh' ? zh : en);
const word = (key) => WorkbenchUI.label(prefs.lang, key);
const nameOf = (photo) => photo.names[prefs.lang === 'zh' ? 0 : 1];
const count = (n) => t(n + ' 项', n + (n === 1 ? ' item' : ' items'));
const extra = {
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  grid: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>',
  flow: '<path d="M3 3h7v11H3zM14 3h7v6h-7zM3 18h7v3H3zM14 13h7v8h-7z"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  filter: '<path d="M3 5h18M6 12h12M10 19h4"/>',
};
function icon(key) {
  const node = WorkbenchUI.icon(key);
  if (extra[key]) node.innerHTML = extra[key];
  return node.outerHTML;
}
function button(act, text, key = '', id = '', pressed, cls = '') {
  return `<button type="button" class="${key ? 'icon ' : ''}${cls}" data-act="${act}" data-id="${id}" ${pressed === undefined ? '' : 'aria-pressed="' + pressed + '"'} title="${text}" aria-label="${text}">${key ? icon(key) : text}</button>`;
}
const closeButton = () => button('close', t('关闭', 'Close'), 'close');
const controls = () => ({
  width: [
    t('侧边栏宽度', 'Panel width'),
    Object.fromEntries([320, 360, 400, 540, 600].map((n) => [n, n + ' px'])),
  ],
  theme: [
    t('外观', 'Theme'),
    { auto: t('跟随系统', 'System'), light: t('浅色', 'Light'), dark: t('深色', 'Dark') },
  ],
  lang: [t('语言', 'Language'), { zh: '简体中文', en: 'English' }],
  scale: [t('文字大小', 'Text size'), { 1: '100%', 1.5: '150%', 2: '200%' }],
  layout: [t('排列方式', 'Layout'), { flow: t('瀑布流', 'Masonry'), grid: t('方形网格', 'Square grid') }],
  size: [
    t('缩略图', 'Thumbnails'),
    { small: t('小', 'Small'), standard: t('标准', 'Standard'), large: t('大', 'Large') },
  ],
  format: [t('下载方式', 'Download as'), { files: t('单独文件', 'Files'), zip: 'ZIP' }],
  fail: [
    t('模拟下载结果', 'Simulated outcome'),
    { off: t('全部成功', 'Success'), on: t('最后一项失败', 'Fail last item') },
  ],
  shape: [
    t('图片比例', 'Orientation'),
    {
      all: t('全部', 'All'),
      wide: t('横图', 'Landscape'),
      tall: t('竖图', 'Portrait'),
      square: t('方图', 'Square'),
    },
  ],
});
function fields(...keys) {
  return keys
    .map((key) => {
      const [label, options] = controls()[key];
      return `<label class="field">${label}<select data-field="${key}">${Object.entries(options)
        .map(
          ([v, s]) =>
            `<option value="${v}" ${v === (prefs[key] ?? views[view].shape) ? 'selected' : ''}>${s}</option>`,
        )
        .join('')}</select></label>`;
    })
    .join('');
}
function applyTheme() {
  root.dataset.theme = prefs.theme === 'auto' ? (system.matches ? 'dark' : 'light') : prefs.theme;
}
system.addEventListener('change', applyTheme);
function render() {
  applyTheme();
  root.lang = t('zh-CN', 'en');
  root.style.setProperty('--panel-width', prefs.width + 'px');
  root.style.setProperty('--browser-text-scale', prefs.scale);
  root.dataset.gridSize = prefs.size;
  demo.innerHTML = `<img alt="" src="../../icons/icon-128.png"><div><h1>Image Collector</h1><small>${t('交互原型 · 模拟下载', 'Prototype · Simulated downloads')}</small></div>${fields('width', 'theme', 'lang', 'scale', 'fail')}`;
  $('#identity').innerHTML =
    `<img src="photos/${photos[1].file}" alt=""><div class="grow"><h2>Alpine Studio</h2><small>gallery.example</small></div>${button('refresh', t('重新扫描', 'Rescan'), 'refresh')}${button('more', t('显示选项', 'Display options'), 'more')}`;
  $('nav').innerHTML = pages
    .map(
      (k) =>
        `<button data-act="view" data-id="${k}" ${view === k ? 'aria-current="page"' : ''}>${icon(k)}${word(k)}</button>`,
    )
    .join('');
  tools.replaceChildren();
  $('#list').replaceChildren();
  grid.hidden = footer.hidden = !views[view];
  if (views[view]) {
    const state = views[view];
    const tags = {
      all: t('全部', 'All'),
      original: t('原图', 'Original'),
      large: t('大图', 'Large'),
      gif: t('动图', 'GIF'),
      video: t('视频', 'Video'),
    };
    tools.innerHTML = `<div class="row"><h1 class="grow" id="total"></h1>
      ${button('search', t('搜索', 'Search'), 'search', '', !!state.query)}
      ${button('filter', word('filters'), 'filter', '', state.shape !== 'all')}
      ${button('layout', prefs.layout === 'flow' ? t('方形网格', 'Grid') : t('瀑布流', 'Masonry'), prefs.layout === 'flow' ? 'grid' : 'flow')}</div>
      <input type="search" id="search" aria-label="${t('搜索', 'Search')}" placeholder="${t('搜索图片名称', 'Search by name')}" ${state.query ? '' : 'hidden'}>
      <div class="tags">${Object.entries(tags)
        .map(([key, text]) => button('tag', text, '', key, state.filter === key))
        .join('')}</div>`;
    $('#search').value = state.query;
    renderGrid();
    scrollArea.scrollTop = state.top;
  } else {
    grid.replaceChildren();
    renderList();
  }
}
function notify(message) {
  const notice = $('#notice');
  clearTimeout(noticeTimer);
  notice.hidden = false;
  notice.style.bottom = footer.offsetHeight + 12 + 'px';
  notice.textContent = message;
  noticeTimer = setTimeout(() => (notice.hidden = true), 3000);
}
function showSheet(title, html) {
  sheet.innerHTML = `<div class="stack"><div class="row"><h1 class="grow" id="heading">${title}</h1>${closeButton()}</div>${html}</div>`;
  sheet.showModal();
}
function changeView(next) {
  if (views[view]) views[view].top = scrollArea.scrollTop;
  view = next;
  scrollArea.scrollTop = 0;
  $('#notice').hidden = true;
  render();
}
// Extra test media use static posters. The original dimensions are simulated.
photos.push(
  { id: 27, w: 800, h: 800, file: 'square.jpg', names: ['方形湖景', 'Square lake'] },
  { id: 28, w: 320, h: 1600, file: 'long.jpg', names: ['长幅山景', 'Tall mountains'] },
);
for (const item of photos) {
  item.kind = item.id === 23 ? 'gif' : [22, 14].includes(item.id) ? 'video' : 'jpg';
  item.original = item.id % 3 !== 0;
  item.factor = item.id % 2 ? 3 : 1;
  item.dim = item.w * item.factor + ' × ' + item.h * item.factor;
  item.shape = item.w === item.h ? 'square' : item.w > item.h ? 'wide' : 'tall';
}
function pool() {
  return view === 'library' ? photos.filter((p) => favorites.has(p.id)) : photos;
}
function scope() {
  return WorkbenchCore.resolveScope(pool(), visible, views[view].selected, 'id');
}
function card(p) {
  const chosen = views[view].selected.has(p.id);
  return `<article data-key="${p.id}" class="${chosen ? 'selected' : ''}">
    <button class="photo" data-act="open" data-id="${p.id}"><img loading="lazy" alt="${nameOf(p)}" src="photos/${p.file}"></button>
    ${button('select', t('选择', 'Select') + ' ' + nameOf(p), chosen ? 'check' : 'disabled', p.id, chosen)}
    ${button('fav', word('favorite') + ' ' + nameOf(p), 'star', p.id, favorites.has(p.id))}
    ${button('one', t('下载', 'Download') + ' ' + nameOf(p), 'tasks', p.id)}
    <small class="dims">${p.dim}</small>${p.kind === 'jpg' ? '' : '<small class="type">' + p.kind.toUpperCase() + '</small>'}
    </article>`;
}
function renderGrid() {
  const s = views[view];
  visible = pool().filter(
    (p) =>
      (s.filter === 'all' ||
        s.filter === p.kind ||
        (s.filter === 'original' && p.original) ||
        (s.filter === 'large' && Math.max(p.w, p.h) * p.factor >= 1920)) &&
      (s.shape === 'all' || s.shape === p.shape) &&
      p.names.join(' ').toLowerCase().includes(s.query.trim().toLowerCase()),
  );
  $('#total').textContent = count(visible.length);
  grid.innerHTML = visible.map(card).join('');
  $('#list').innerHTML = visible.length
    ? ''
    : `<div class="empty"><p>${pool().length ? t('没有匹配的图片', 'No matches') : word('libraryEmpty')}</p>
    ${pool().length ? button('reset', word('clearFilter')) : button('view', word('page'), '', 'page')}</div>`;
  place();
  renderBar();
}
function place() {
  if (!views[view] || !grid.clientWidth) return;
  const style = getComputedStyle(root);
  const minHeight = parseFloat(style.getPropertyValue('--min-card-height'));
  const captionWidth = parseFloat(style.getPropertyValue('--caption-width'));
  const gap = parseFloat(style.getPropertyValue('--grid-gap'));
  const min = parseFloat(style.getPropertyValue('--size-grid-' + prefs.size)) * Number(prefs.scale);
  const cols = Math.max(1, Math.floor((grid.clientWidth + gap) / (min + gap)));
  const width = (grid.clientWidth + gap) / cols - gap;
  const heights = Array(cols).fill(0);
  [...grid.children].forEach((node, i) => {
    const p = visible[i],
      col = heights.indexOf(Math.min(...heights));
    const height =
      prefs.layout === 'grid' ? width : Math.min(width * 2.2, Math.max(minHeight, (width * p.h) / p.w));
    Object.assign(node.style, {
      left: col * (width + gap) + 'px',
      top: heights[col] + 'px',
      width: width + 'px',
      height: height + 'px',
    });
    node.querySelector('.dims').hidden = width < captionWidth * Number(prefs.scale);
    heights[col] += height + gap;
  });
  grid.style.height = Math.max(0, ...heights) - (visible.length ? gap : 0) + 'px';
}
new ResizeObserver(place).observe(scrollArea);
const edgeObserver = new ResizeObserver(() => {
  const panel = $('main');
  panel.style.setProperty('--head', $('header').offsetHeight + 'px');
  panel.style.setProperty('--foot', footer.offsetHeight + 'px');
});
edgeObserver.observe($('header'));
edgeObserver.observe(footer);
grid.addEventListener(
  'error',
  (event) => {
    if (event.target.tagName === 'IMG') {
      const b = event.target.closest('button');
      b.dataset.act = 'reload';
      b.textContent = t('加载失败，点击重试', 'Load failed. Retry');
    }
  },
  true,
);
function jobStatus(job) {
  if (job === active) return t('模拟下载中', 'Simulating') + ' ' + job.done + ' / ' + job.items.length;
  if (job.cancelled) return t('已取消', 'Cancelled');
  return t('模拟完成 ', 'Simulated ') + count(job.done) + (job.failed ? t('，1 项失败', ', 1 failed') : '');
}
function renderBar() {
  if (!views[view]) return;
  if (preview.open) {
    const one = preview.querySelector('[data-act=one]');
    one.disabled = !!active;
    one.textContent = active ? t('下载中', 'Busy') : t('下载', 'Download');
    one.setAttribute('aria-label', one.textContent);
  }
  const s = scope();
  grid.classList.toggle('choosing', s.selected);
  for (const b of grid.querySelectorAll('[data-act=one]')) b.disabled = !!active;
  const job = active || feedback;
  if (job) {
    footer.innerHTML = `<div class="row"><strong role="status" class="grow ${job.failed ? 'error' : ''}">${jobStatus(job)}</strong>
      ${active ? button('cancel', t('取消', 'Cancel')) : (job.failed ? button('retry', word('retry'), '', job.id) : button('view', word('viewTasks'), '', 'tasks')) + button('dismiss', t('关闭', 'Dismiss'), 'close')}</div>
      ${active ? '<progress max="' + job.items.length + '" value="' + job.done + '"></progress>' : ''}`;
    return;
  }
  const label = s.selected ? t('下载选中', 'Download selected') : t('下载全部', 'Download all');
  footer.innerHTML = `${s.hiddenCount ? `<div class="row warning"><span class="grow">${t('含筛选隐藏的 ' + s.hiddenCount + ' 项', s.hiddenCount + ' hidden by filters')}</span>${button('keep', word('keepVisible'))}</div>` : ''}
    <div class="row">
    <label><input type="checkbox" id="all">${t('全选', 'All')}</label>
    ${s.selected ? button('clear', t('取消选择', 'Clear selection'), 'close') : ''}
    <button class="primary grow" data-act="download" ${s.targets.length ? '' : 'disabled'}>${icon('tasks')}${label} ${s.targets.length}${prefs.format === 'zip' ? ' · ZIP' : ''}</button>
    ${button('options', word('downloadSettings'), 'more')}</div>`;
  Object.assign($('#all'), WorkbenchCore.selectionState(visible, views[view].selected, 'id'), {
    disabled: !visible.length,
  });
}
function updateSelection() {
  feedback = null;
  for (const node of grid.children) {
    const chosen = views[view].selected.has(+node.dataset.key);
    node.classList.toggle('selected', chosen);
    const b = node.querySelector('[data-act=select]');
    if (b.getAttribute('aria-pressed') !== String(chosen)) {
      b.setAttribute('aria-pressed', chosen);
      b.innerHTML = icon(chosen ? 'check' : 'disabled');
    }
  }
  renderBar();
}
function start(items, retry = null, format = prefs.format) {
  if (active || !items.length) return;
  preview.close();
  const job = { id: jobs.length, items: [...items], done: 0, format, fail: !retry && prefs.fail === 'on' };
  if (retry) retry.retried = true;
  jobs.unshift(job);
  active = job;
  feedback = null;
  const tick = () => {
    if (active && footer.querySelector('progress') && views[view]) {
      footer.querySelector('progress').value = job.done;
      footer.querySelector('[role=status]').textContent = jobStatus(job);
    } else renderBar();
    if (view === 'tasks') renderList();
    if (active !== job) return;
    setTimeout(
      () => {
        if (active !== job) return;
        if (job.fail && job.done === items.length - 1) job.failed = items.at(-1);
        else job.done++;
        if (job.failed || job.done === items.length) {
          active = null;
          feedback = job;
          if (!job.failed)
            setTimeout(() => {
              if (feedback === job) {
                feedback = null;
                renderBar();
              }
            }, 3000);
        }
        tick();
      },
      Math.max(140, 1200 / items.length),
    );
  };
  tick();
}
function renderList() {
  let html = '';
  if (view === 'settings') html = fields('theme', 'lang', 'scale', 'layout', 'size', 'format', 'fail');
  if (view === 'history')
    html = historyItems
      .map(
        (p) =>
          `<button class="item row" data-act="revisit" data-id="${p.id}"><img alt="" src="photos/${p.file}"><strong class="grow">${nameOf(p)}</strong>${icon('next')}</button>`,
      )
      .join('');
  if (view === 'tasks')
    html = jobs
      .map(
        (j) => `<section class="item row">
    <img alt="" src="photos/${j.items[0].file}"><div class="grow"><strong>${j.format === 'zip' ? 'ZIP' : t('文件', 'Files')} · ${count(j.items.length)}</strong>
    <div class="${j.failed ? 'error' : 'muted'}">${jobStatus(j)}</div>
    ${j.failed ? nameOf(j.failed) + t(' · 模拟网络错误', ' · Simulated network error') : ''}</div>
    ${j.failed && !j.retried && !active ? button('retry', word('retry'), '', j.id) : ''}
    ${active === j ? button('cancel', t('取消', 'Cancel')) : ''}</section>`,
      )
      .join('');
  $('#list').innerHTML =
    `<h1>${word(view)}</h1>${html || '<div class="empty">' + (view === 'history' ? t('预览过的图片会出现在这里', 'Preview history appears here') : word('emptyTasks')) + button('view', word('page'), '', 'page') + '</div>'}`;
}
function openPhoto(p) {
  current = p;
  zoom = 1;
  const i = historyItems.indexOf(p);
  if (i >= 0) historyItems.splice(i, 1);
  historyItems.unshift(p);
  const focus = preview.querySelector(':focus')?.dataset.act;
  preview.innerHTML = `<div class="row"><div class="grow"><h2 id="caption">${nameOf(p)}</h2><small>${p.dim} · ${visible.indexOf(p) + 1} / ${visible.length}</small></div>${closeButton()}</div>
    <div id="stage"><img src="photos/${p.file}" alt="${nameOf(p)}"></div>
    <div class="row">${button('prev', t('上一张', 'Previous'), 'previous')}${button('minus', t('缩小', 'Zoom out'), 'minus')}
    <button data-act="fit">100%</button>${button('plus', t('放大', 'Zoom in'), 'plus')}${button('next', t('下一张', 'Next'), 'next')}</div>
    <div class="row">${button('fav', word('favorite'), 'star', p.id, favorites.has(p.id))}
    ${button('select', views[view].selected.has(p.id) ? t('已选', 'Selected') : t('选择', 'Select'), '', p.id, views[view].selected.has(p.id))}
    ${button('one', active ? t('下载中', 'Busy') : t('下载', 'Download'), '', p.id, undefined, 'primary grow')}</div>`;
  preview.querySelector('[data-act=one]').disabled = !!active;
  if (!preview.open) preview.showModal();
  preview.querySelector('[data-act="' + (focus || 'close') + '"]').focus();
  fit();
}
function fit() {
  const stage = $('#stage');
  if (!stage) return;
  const k = Math.min(stage.clientWidth / current.w, stage.clientHeight / current.h) * zoom;
  stage.firstChild.style.width = current.w * k + 'px';
  stage.scrollTop = (stage.scrollHeight - stage.clientHeight) / 2;
  stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
  preview.querySelector('[data-act=fit]').textContent = Math.round(zoom * 100) + '%';
}
function step(dir) {
  openPhoto(visible[(visible.indexOf(current) + dir + visible.length) % visible.length]);
}
preview.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    step(e.key === 'ArrowLeft' ? -1 : 1);
  }
});
preview.addEventListener('click', (e) => {
  const r = preview.getBoundingClientRect();
  if (
    e.target === preview &&
    (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
  )
    preview.close();
});
preview.addEventListener('close', () => {
  if (view === 'library') renderGrid();
  const target = grid.querySelector('[data-key="' + current.id + '"] .photo') || $('nav [aria-current]');
  target.focus({ preventScroll: true });
  const bounds = target.getBoundingClientRect();
  if (
    bounds.top >= footer.getBoundingClientRect().top ||
    bounds.bottom <= $('header').getBoundingClientRect().bottom
  )
    target.scrollIntoView({ block: 'nearest' });
});
window.addEventListener('resize', fit);
function toggle(set, id) {
  if (set.has(id)) set.delete(id);
  else set.add(id);
}
sheet.addEventListener('close', () => {
  if (!sheet.open) document.querySelector('[data-act="' + sheet.dataset.kind + '"]')?.focus();
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'search') {
    views[view].query = e.target.value;
    renderGrid();
  }
});
document.addEventListener('change', (e) => {
  const field = e.target.dataset.field;
  if (field) {
    const desktop = e.target.closest('aside');
    if (field === 'shape') views[view].shape = e.target.value;
    else prefs[field] = e.target.value;
    if (views[view]) views[view].top = scrollArea.scrollTop;
    render();
    if (sheet.open) {
      const kind = sheet.dataset.kind;
      sheet.close();
      showOptions(kind);
      sheet.querySelector('[data-field="' + field + '"]').focus();
    } else (desktop ? demo : $('#list')).querySelector('[data-field="' + field + '"]')?.focus();
  }
  if (e.target.id === 'all') {
    const s = views[view].selected;
    visible.forEach((p) => (e.target.checked ? s.add(p.id) : s.delete(p.id)));
    updateSelection();
    $('#all')?.focus();
  }
});
function showOptions(kind) {
  sheet.dataset.kind = kind;
  if (kind === 'filter') showSheet(word('filters'), fields('shape') + button('reset', word('clearFilter')));
  if (kind === 'more') showSheet(t('显示选项', 'Display options'), fields('layout', 'size', 'theme', 'lang'));
  if (kind === 'options')
    showSheet(
      word('downloadSettings'),
      fields('format', 'fail') +
        '<small>' +
        t('仅模拟下载，不会保存文件。', 'Simulation only. No files saved.') +
        '</small>',
    );
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, id } = b.dataset;
  const p = photos.find((item) => item.id === Number(id));
  const s = views[view];
  switch (act) {
    case 'view':
      changeView(id);
      $('nav [aria-current]').focus();
      break;
    case 'refresh':
      changeView('page');
      notify(t('模拟扫描完成 · ', 'Scan simulated · ') + count(photos.length));
      break;
    case 'close':
      b.closest('dialog').close();
      break;
    case 'filter':
    case 'options':
    case 'more':
      showOptions(act);
      break;
    case 'layout':
      prefs.layout = prefs.layout === 'grid' ? 'flow' : 'grid';
      render();
      $('[data-act=layout]').focus();
      break;
    case 'search':
      $('#search').hidden = !$('#search').hidden;
      b.setAttribute('aria-pressed', !$('#search').hidden);
      if (!$('#search').hidden) $('#search').focus();
      else {
        s.query = $('#search').value = '';
        renderGrid();
      }
      break;
    case 'reset':
      sheet.close();
      Object.assign(s, browsing(), { selected: s.selected });
      render();
      $('[data-act=filter]').focus();
      break;
    case 'tag':
      s.filter = s.filter === id ? 'all' : id;
      s.top = 0;
      render();
      tools.querySelector('[data-id="' + id + '"]').focus();
      break;
    case 'reload':
      renderGrid();
      break;
    case 'open':
      openPhoto(p);
      break;
    case 'revisit':
      Object.assign(views.page, { query: '', shape: 'all', filter: 'all', top: 0 });
      changeView('page');
      openPhoto(p);
      break;
    case 'next':
    case 'prev':
      step(act === 'next' ? 1 : -1);
      break;
    case 'fit':
    case 'plus':
    case 'minus':
      zoom = act === 'fit' ? 1 : Math.min(6, Math.max(0.5, zoom + (act === 'plus' ? 0.5 : -0.5)));
      fit();
      break;
    case 'fav':
      toggle(favorites, p.id);
      if (!favorites.has(p.id)) views.library.selected.delete(p.id);
      document
        .querySelectorAll('[data-act=fav][data-id="' + id + '"]')
        .forEach((el) => el.setAttribute('aria-pressed', favorites.has(p.id)));
      if (view === 'library' && !preview.open) {
        const index = visible.indexOf(p);
        renderGrid();
        (
          grid.children[Math.min(index, visible.length - 1)]?.querySelector('[data-act=fav]') ||
          $('nav [aria-current]')
        ).focus();
      }
      break;
    case 'select':
      toggle(s.selected, p.id);
      updateSelection();
      if (preview.open) {
        b.setAttribute('aria-pressed', s.selected.has(p.id));
        b.textContent = s.selected.has(p.id) ? t('已选', 'Selected') : t('选择', 'Select');
        b.setAttribute('aria-label', b.textContent);
      }
      break;
    case 'keep':
      s.selected = new Set(visible.filter((item) => s.selected.has(item.id)).map((item) => item.id));
      updateSelection();
      break;
    case 'clear':
      s.selected.clear();
      updateSelection();
      $('#all')?.focus();
      break;
    case 'one':
      start([p], null, 'files');
      break;
    case 'download':
      start(scope().targets);
      break;
    case 'cancel':
      if (active) {
        active.cancelled = true;
        active = null;
        feedback = null;
        renderBar();
        if (view === 'tasks') renderList();
      }
      break;
    case 'dismiss':
      feedback = null;
      renderBar();
      break;
    case 'retry': {
      const job = jobs.find((item) => item.id === +id);
      start([job.failed], job, job.format);
      break;
    }
  }
});
render();
