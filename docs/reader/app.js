import { article, latest, layout, normalize, edition, parseSubscription, exportOPML } from '../core.mjs?v=cf2faabf6dd1';

const $ = s => document.querySelector(s);
const main = $('main'), panel = $('#panel');
const base = new URL('../', location.href);
const daily = new URL('feed.json', base).href;
const icons = {
  首页:'M3 5.5Q3 4 4.5 4H10q1.5 0 1.5 1.5v13Q11.5 20 10 20H4.5Q3 20 3 18.5ZM15.5 5.2q0-1.2 1.2-1.2h3.1Q21 4 21 5.2v3.6q0 1.2-1.2 1.2h-3.1q-1.2 0-1.2-1.2ZM15.5 14H21m-5.5 4.8H21',
  书架:'M3 5q0-1 1-1h2q1 0 1 1v14q0 1-1 1H4q-1 0-1-1ZM10.5 4v16M14 6q-.3-1.1.8-1.4l2.1-.6q1-.2 1.3.8l3.3 13.4q.2 1-.8 1.2l-2.2.6q-1 .2-1.2-.8Z',
  收藏:'M5.2 6q0-3 3-3h7.6q3 0 3 3v13.9q0 1.7-1.5.8l-4.4-2.9q-.9-.6-1.8 0l-4.4 2.9q-1.5.9-1.5-.8Z',
  search:'M17.6 10.4a7.2 7.2 0 1 1-14.4 0 7.2 7.2 0 1 1 14.4 0Zm-2.1 5.1L21 21',
  more:'M5 12h.01M12 12h.01M19 12h.01',
  theme:'M20.9 14.3A9.2 9.2 0 0 1 9.7 3.1a9 9 0 1 0 11.2 11.2Z',
  sun:'M16.4 12a4.4 4.4 0 1 1-8.8 0 4.4 4.4 0 1 1 8.8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  type:'M2 19l4-10 4 10m-6.5-3.5h5M11 19l5.5-15L22 19m-9-5h7',
  add:'M12 4v16M4 12h16', close:'M6.5 6.5l11 11M17.5 6.5l-11 11',
  refresh:'M20.2 9A8.6 8.6 0 1 0 20 16M20.2 3.8V9H15',
  rss:'M4 4c8.8 0 16 7.2 16 16M4 10a10 10 0 0 1 10 10M7 18.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
  prev:'M14.8 5.5 8.3 12l6.5 6.5', next:'M9.2 5.5l6.5 6.5-6.5 6.5',
  external:'M5.5 18.5l13-13M7 5.5h11.5V17', down:'M5.5 9l6.5 6.5L18.5 9',
  list:'M3.5 5.5h17m-17 6.5h17m-17 6.5h17',
  expand:'M3.5 4.5h17m-17 4H14m-10.5 7h17m-17 4H14',
  export:'M12 15V2.8M7.8 7 12 2.8 16.2 7M7 10H6q-2 0-2 2v7q0 2 2 2h12q2 0 2-2v-7q0-2-2-2h-1',
};
const icon = name => `<svg aria-hidden="true" class="i-${name}" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const words = Intl.Segmenter && new Intl.Segmenter('zh', {granularity:'word'});
function headline(title) {
  const html = esc(title).replace(/[a-z0-9.]+(?:-[a-z0-9.]+)+/gi, '<span>$&</span>');
  if (!words) return html;
  return html.replace(/\p{Script=Han}{2,}/gu, run =>
    '<span class="han">' + Array.from(words.segment(run), w => w.segment).join('<wbr>') + '</span>');
}
const button = (action, title, symbol, extra = '') =>
  `<button data-action="${action}" title="${title}" aria-label="${title}" ${extra}>${icon(symbol)}</button>`;
const get = (key, fallback) => JSON.parse(localStorage.getItem('folio.' + key) || 'null') ?? fallback;
function save(key, value) {
  try {
    localStorage.setItem('folio.' + key, JSON.stringify(value));
    return true;
  } catch { toast('本机存储空间不足，未保存'); return false; }
}
const tabs = ['首页','书架','收藏'];
const feeds = new Map();
let sources = get('sources', [{ url: daily, name: 'AI Daily' }]);
let saved = get('saved', []), compact = get('compact', false);
let view = '首页', selected, rows = [], archive = [], past, current, timer;
let date = new URL(location.href).searchParams.get('date') || '';
if (!/^\d{4}-\d\d-\d\d$/.test(date)) date = '';
selected = date ? daily : sources.find(s => s.url === history.state?.selected)?.url;
if (selected) {
  view = '订阅';
  date ||= history.state?.date || '';
}
const format = (time, opts) => new Date(time).toLocaleDateString('zh-CN', opts);
const day = time => format(time, {month:'long',day:'numeric'}) + '  ' + format(time, {weekday:'short'});
const stampOf = item => item?.date ? day(item.date+'T12:00:00') : item?.time ? day(item.time) : '';
const sourceName = source => sources.find(s => s.url === source)?.name || feeds.get(source)?.title;
const stories = () => sources.flatMap(s => feeds.get(s.url)?.items || []);
const isSaved = item => saved.some(a => a.id === item.id);
const brief = row => row.summary.replace(/\*\*/g,'');
function http(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return '';
}
const closeBtn = button('close','关闭','close');
function toast(text) {
  (panel.open ? panel : document.body).append($('#toast'));
  $('#toast').textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => $('#toast').textContent = '', 3000);
}
function theme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('[data-action="theme"]').innerHTML = icon(dark ? 'sun' : 'theme') + (dark ? '浅色模式' : '深色模式');
}
document.querySelectorAll('[data-action]').forEach(b => {
  if (icons[b.dataset.action]) b.insertAdjacentHTML('afterbegin', icon(b.dataset.action));
});
theme(get('dark', matchMedia('(prefers-color-scheme:dark)').matches));

$('nav').innerHTML = tabs.map(t => `<button data-tab="${t}" aria-label="${t}">${icon(t)}<span>${t}</span></button>`).join('');
function navigation() {
  const active = view === '订阅' ? '书架' : view;
  for (const b of $('nav').children) b.setAttribute('aria-pressed', b.dataset.tab === active);
  $('[data-action="compact"]').innerHTML = compact ? icon('expand') + '显示摘要' : icon('list') + '仅看标题';
}
function list(plan, grouped = false, mast = '') {
  if (!plan.sections.length) return view === '收藏'
    ? `<div class="empty">${icon('收藏')}<h2>暂无收藏</h2><p>轻点文章旁的书签，稍后在这里阅读。</p></div>`
    : mast + '<p class="empty">暂无内容</p>';

  let lead = '', body = '';
  for (const {key,items} of plan.sections) {
    const label = grouped ? key : key ? format(key+'T12:00:00', {year:'numeric',month:'long',day:'numeric'}) : '无日期';
    let articles = '';
    for (const item of items) {
      const first = mast && !compact && !lead && (!grouped || item.id === plan.leadId);
      const card = story(item, rows.push(item)-1, grouped, first);
      if (first) lead = card;
      else articles += card;
    }
    if (!articles) continue;
    body += `<section>${label ? `<h2>${esc(label)}</h2>` : ''}${articles}</section>`;
  }
  const style = compact ? 'headlines' : grouped ? 'edition' : 'stream';
  const contents = body ? `<div class="contents ${style}">${body}</div>` : '';
  if (!mast) return contents;
  return `<div class="publication${lead && body ? ' spread' : ''}">
    ${mast}${lead}${contents}
  </div>`;
}
const photo = item => http(item.image ?? item.media.find(m => m.type === 'image')?.url);
function story(a, i, grouped, lead) {
  const domain = http(a.url) ? new URL(a.url).hostname.replace(/^www\./,'') : '';
  let meta = [sourceName(a.source) || a.publisher, a.category];
  if (grouped) meta = [domain,a.category];
  else if (view === '订阅') {
    const time = a.time && new Date(a.time);
    meta = [a.category, time && (lead ? format(time) : time.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}))];
  }
  const image = !compact && photo(a);
  const title = !compact && a.headline || a.title;
  const summary = a.subhead || brief(a);
  const showSummary = !compact && (lead || !grouped || a.subhead) && summary && summary !== title;
  return `<article class="${lead ? 'lead' : ''}">
    <button class="story" data-open="${i}">
      ${image ? `<img src="${esc(image)}" loading="${lead && i === 0 ? 'eager' : 'lazy'}" decoding="async" alt="">` : ''}
      <span class="copy">
        <span class="meta">${meta.filter(Boolean).map(esc).join('<s>·</s>')}</span>
        <strong>${headline(title)}</strong>
        ${showSummary ? `<span class="dek">${esc(summary.slice(0,300))}</span>` : ''}
      </span>
    </button>
    ${bookmark(a,i)}
  </article>`;
}
function bookmark(item, i) {
  const on = isSaved(item);
  return button('bookmark', on ? '取消收藏' : '收藏', '收藏', `data-index="${i}" aria-pressed="${on}"`);
}
function home() {
  return sources.map((s,i) => {
    const plan = latest(feeds.get(s.url)?.items || []);
    if (!plan.sections.length) return '';
    const first = plan.sections[0].items[0];
    const stamp = stampOf(first);
    return list(plan, true, `<div class="mast">
      <h1><button data-source="${i}">${esc(s.name)}${icon('next')}</button></h1>
      <small>${esc(stamp)}</small></div>`);
  }).join('');
}

function render() {
  navigation();
  rows = [];
  const errors = sources.filter(s => (!selected || selected === s.url) && feeds.get(s.url)?.error);
  const warning = errors.length ? `<button class="warn" data-tab="书架">${errors.length} 个源未更新，前往书架查看 ↗</button>` : '';
  if (view === '首页') {
    const content = home();
    main.innerHTML = warning + (content || (!warning ? '<button class="primary center" data-action="add">添加订阅</button>' : ''));
    return;
  }
  if (view === '书架') {
    main.innerHTML = `<div class="line shelf-title"><h1>书架</h1>
      ${button('export','导出 OPML','export')}</div>
      <div class="shelf">${sources.map((s,i) => {
        const feed = feeds.get(s.url);
        const first = latest(feed?.items || []).sections[0]?.items[0];
        const stamp = stampOf(first);
        const image = first && photo(first);
        return `<div class="source">
          <button data-source="${i}">
            ${image ? `<img alt="" src="${esc(image)}" loading="lazy">` : ''}
            <span><strong>${esc(s.name)}</strong>
              <small>${esc(first?.title || (s.local ? '本地文件' : new URL(s.url).host))}</small></span>
            <small>${esc(stamp)}</small>
          </button>
          ${button('edit','管理订阅','more', `data-edit="${i}"`)}
          ${feed?.error ? `<p class="warn">${esc(feed.error)}</p>` : ''}
        </div>`;
      }).join('')}</div>
      <button class="new" data-action="add">${icon('add')} 添加订阅</button>`;
    return;
  }
  const items = view === '订阅' ? feeds.get(selected)?.items || [] : view === '收藏' ? saved : stories();
  if (view === '订阅' && items.some(a => a.date)) {
    const archived = selected === daily && past?.date === date;
    const extra = items.filter(a => !a.date);
    const ungrouped = date === 'other' && extra.length > 0;
    const issue = layout(archived ? past.items : items, {mode:'edition', date});
    const dates = selected === daily && archive.length ? archive : issue.issues;
    const index = ungrouped ? -1 : dates.indexOf(issue.date);
    const mast = `<div class="mast">
      <h1>${esc(sourceName(selected))}</h1>
      <div class="issuebar">
        ${button('prev','上一期','prev',index < 0 || index === dates.length-1 ? 'disabled' : '')}
        <label>${ungrouped ? '未分期文章' : format(issue.date + 'T12:00:00', {year:'numeric',month:'long',day:'numeric'})} ${icon('down')}
          <select aria-label="选择期次">
            ${dates.map((d,i) => `<option ${i === index ? 'selected' : ''}>${d}</option>`).join('')}
            ${extra.length ? `<option value="other" ${ungrouped ? 'selected' : ''}>未分期文章</option>` : ''}
          </select>
        </label>
        ${button('next','下一期','next',index <= 0 ? 'disabled' : '')}
        ${selected === daily ? button('rss','订阅 AI Daily','rss') : ''}
      </div>
    </div>`;
    main.innerHTML = warning + (ungrouped ? list(layout(extra),false,mast) : list(issue,true,mast));
    $('select').onchange = e => openIssue(e.target.value);
  } else {
    const query = $('#query')?.value.trim();
    if (view === '搜索' && !query) {
      main.replaceChildren();
      return;
    }
    const plan = layout(items, {mode:view === '收藏' ? 'saved' : 'timeline', query});
    main.innerHTML = warning + (view === '订阅'
      ? list(plan, false, `<div class="mast"><h1>${esc(sourceName(selected))}</h1></div>`)
      : (view === '搜索' ? '' : '<h1>收藏</h1>') + list(plan));
  }
}

let generation = 0;
async function openIssue(value) {
  const id = ++generation;
  if (selected === daily && value !== 'other' && value !== past?.date && !feeds.get(daily)?.items?.some(a => a.date === value)) {
    try {
      const res = await fetch(new URL(`data/${value}.json`, base));
      if (!res.ok) throw Error();
      const items = edition(await res.json(), base);
      if (id !== generation) return;
      past = { date:value, ...normalize({ title:'AI Daily', items }, daily) };
    } catch {
      if (id !== generation) return;
      toast('该期暂时无法打开');
      value = '';
    }
  }
  date = value;
  history.replaceState({view, selected, date}, '', selected === daily && date ? '?date=' + date : location.pathname);
  render();
  scrollTo(0,0);
}
function go(tab, source, restore = false) {
  generation++;
  view = source ? '订阅' : tab;
  selected = source?.url;
  date = restore ? history.state?.date || '' : '';
  if (!restore) history.pushState({view, selected, date}, '', location.pathname);
  $('#query')?.remove();
  if (tab === '搜索') {
    main.insertAdjacentHTML('beforebegin','<input type="search" id="query" placeholder="搜索文章" aria-label="搜索文章">');
    $('#query').oninput = render;
    $('#query').focus();
  }
  if (selected === daily && date) openIssue(date);
  else render();
  if (selected === daily && !archive.length) loadArchive();
  if (!restore) scrollTo(0,0);
}
window.onpopstate = () => {
  const {view:tab, selected:url, reading} = history.state || {};
  if (reading) {
    const i = rows.findIndex(item => item.id === reading);
    if (i >= 0) openStory(i, true);
    return;
  }
  if (panel.open) panel.close();
  if (view === tab && selected === url && date === history.state?.date) return;
  const source = url === daily ? {url} : sources.find(s => s.url === url);
  go(tab && tab !== '订阅' ? tab : '首页', source, true);
};
function dialog(html, type = '') {
  document.body.append($('#toast'));
  panel.className = type;
  panel.innerHTML = html;
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
}
panel.onclose = () => {
  if (panel.open) return;
  if (panel.className === 'detail' && history.state?.reading) history.back();
  document.body.append($('#toast'));
  panel.className = '';
  panel.replaceChildren();
  if (view === '收藏') render();
};
panel.onclick = e => {
  if (e.target === panel) {
    const r = panel.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) panel.close();
  }
};
function block({type, text, url, alt}) {
  const src = esc(http(url));
  switch (type) {
    case 'paragraph': return `<p>${esc(text).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>')}</p>`;
    case 'context': return `<blockquote><h3>背景</h3>${esc(text)}</blockquote>`;
    case 'source': return src ? `<a href="${src}" target="_blank" rel="noopener noreferrer">阅读原文 · ${esc(new URL(url).hostname)} ${icon('external')}</a>` : '';
    case 'image': return src ? `<img alt="${esc(alt)}" loading="lazy" decoding="async" src="${src}">` : '';
    case 'video': return `<video controls playsinline preload="none" src="${src}"></video>`;
    case 'audio': return `<audio controls preload="none" src="${src}"></audio>`;
  }
}
const sizes = [16,18,20,23];
function typography(size, serif) {
  panel.style.setProperty('--size', sizes[size] + 'px');
  panel.dataset.serif = serif;
  panel.querySelectorAll('[data-size]').forEach(b => b.setAttribute('aria-pressed',+b.dataset.size === size));
  panel.querySelectorAll('[data-serif]').forEach(b => b.setAttribute('aria-pressed',b.dataset.serif === String(serif)));
}
function openStory(i, restore = false) {
  current = i;
  const a = rows[i], next = rows[i+1];
  if (!restore) {
    const state = {view, selected, date, reading:a.id};
    if (panel.open) history.replaceState(state,'');
    else history.pushState(state,'');
  }
  const story = article(a);
  const split = a.headline && a.subhead && story.title === a.headline + '：' + a.subhead;
  dialog(`<div class="toolbar" tabindex="-1" autofocus>
      <div class="line">${closeBtn}<small>${i+1} / ${rows.length}</small>
        ${button('type','阅读排版','type','aria-controls="typeset" aria-expanded="false"')}
        ${bookmark(a,i)}${button('back','上一篇','prev', i ? '' : 'disabled')}${button('forward','下一篇','next',next ? '' : 'disabled')}</div>
      <div id="typeset" hidden>
        <div role="group" aria-label="正文字号">${sizes.map((n,j)=>`<button data-size="${j}" aria-label="${n} 像素">A</button>`).join('')}</div>
        <div role="group" aria-label="正文字体"><button data-serif="false">黑体</button><button data-serif="true">宋体</button></div>
      </div>
    </div>
    <div class="reading">
      <div class="meta">${[sourceName(a.source) || a.publisher, a.date || (a.time && format(a.time)), a.category].filter(Boolean).map(esc).join('<s>·</s>')}</div>
      <h1>${headline(split ? a.headline : story.title)}</h1>
      ${split ? `<p class="subhead">${esc(a.subhead)}</p>` : ''}
      <div class="body">${story.blocks.map(block).join('')}</div>
      ${next ? `<button class="read-next" data-action="forward"><span><small>下一篇</small><strong>${headline(next.title)}</strong></span>${icon('next')}</button>` : ''}
    </div>`,'detail');
  typography(get('size',1),get('serif',false));
}
function errorMessage(e) {
  return e instanceof TypeError ? '连接失败，源站可能限制跨域访问。可下载 XML 或 JSON 后导入。' : e.message;
}
async function readFeed(source, file) {
  if (file) return parseSubscription(await file.text(), source);
  const response = await fetch(source, {credentials:'omit', cache:'no-cache', signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error(`订阅请求失败（HTTP ${response.status}）`);
  const feed = parseSubscription(await response.text(), source, response.url);
  if (feed.format === 'opml') throw Error('请用文件导入 OPML 订阅列表');
  return feed;
}
async function update(s) {
  try {
    feeds.set(s.url, s.local ? s.local : await readFeed(s.url));
  } catch (e) { feeds.set(s.url, { ...feeds.get(s.url), error:errorMessage(e) }); }
}
function redraw() {
  if (panel.open && panel.className === 'detail') panel.addEventListener('close', render, {once:true});
  else render();
}
async function loadArchive() {
  try {
    const res = await fetch(new URL('data/manifest.json',base), {cache:'no-cache'});
    archive = (await res.json()).filter(e => e.total && /^\d{4}-\d\d-\d\d$/.test(e.date)).map(e => e.date);
  } catch { return; }
  if (selected === daily) redraw();
}
async function refresh(initial = false) {
  const b = $('[data-action="refresh"]');
  b.disabled = true;
  const id = generation;
  const requests = sources.filter(s => s.url !== daily).map(update);
  const first = sources.find(s => s.url === daily);
  if (first || selected === daily) {
    await update(first || {url:daily});
    if (selected === daily && id === generation) {
      if (date) await openIssue(date);
      else redraw();
      requests.push(loadArchive());
    } else if (initial && view === '首页' && requests.length) redraw();
  }
  await Promise.all(requests);
  b.disabled = false;
  if (!initial) toast(sources.some(s => feeds.get(s.url)?.error) ? '部分订阅未更新' : '订阅已刷新');
  redraw();
}
function storeSources(next) {
  if (!save('sources', next)) return;
  sources = next;
  panel.close();
  go('书架');
}
function addSource() {
  dialog(`<div class="line"><h2>添加订阅</h2>${closeBtn}</div>
    <form><label>订阅地址<input name="url" type="url" placeholder="https://…" required autofocus></label>
    <p class="note">支持可跨域访问的 RSS、Atom 和 JSON Feed。直接从源站读取，不经过第三方代理。</p>
    <button class="primary">添加订阅</button></form>
    <label class="upload">导入 XML、JSON 或 OPML 文件<input type="file" accept=".rss,.atom,.xml,.json,.opml"></label>
    ${sources.some(s => s.url === daily) ? '' : '<button data-action="restore">重新订阅 AI Daily</button>'}
    <p class="warn" role="alert"></p>`);
  const form = $('form'), input = $('.upload input');
  async function add(file, url) {
    const warning = $('#panel .warn');
    try {
      warning.textContent = '正在读取…';
      if (!url) throw Error('请输入有效的 HTTPS 地址');
      if (!file && sources.some(s => s.url === url)) throw Error('该来源已在书架中');
      const feed = await readFeed(url, file);
      if (!warning.isConnected || !panel.open) return;
      if (feed.format === 'opml') {
        const newFeeds = feed.sources.filter(f => !sources.some(s => s.url === f.url));
        if (!newFeeds.length) throw Error('没有可添加的新订阅');
        dialog(`<div class="line"><h2>导入 ${newFeeds.length} 个订阅</h2>${closeBtn}</div>
          <p class="note">确认后将从以下地址直接读取内容</p>
          <ol>${newFeeds.map(s => `<li>${esc(s.url)}</li>`).join('')}</ol>
          <button class="primary" id="import">确认导入</button>`);
        $('#import').onclick = () => { storeSources([...sources,...newFeeds]); refresh(); };
        return;
      }
      if (file && sources.some(s => s.url === url)) throw Error('该文件已在书架中');
      feeds.set(url,feed);
      storeSources([...sources,{ url, name:feed.title, local:file ? feed : undefined }]);
    } catch (e) { warning.textContent = errorMessage(e); }
  }
  form.onsubmit = e => { e.preventDefault(); add(null, http(form.elements.url.value)); };
  input.onchange = () => {
    const file = input.files[0];
    if (file) add(file,'local:' + file.name);
    input.value = '';
  };
  const restore = $('[data-action="restore"]');
  if (restore) restore.onclick = () => add(null,daily);
}
function edit(i) {
  const s = sources[i];
  dialog(`<div class="line"><h2>管理订阅</h2>${closeBtn}</div>
    <form><label>显示名称<input value="${esc(s.name)}" required maxlength="60"></label>
      <p class="note">${esc(s.url)}</p>
      ${sources.length > 1 ? `<label>书架顺序<select>${sources.map((_,j) => `<option value="${j}" ${j===i ? 'selected' : ''}>第 ${j+1} 位</option>`).join('')}</select></label>` : ''}
      <div class="line"><button type="button" class="warn" id="remove">移除订阅</button><button class="primary">保存</button></div>
    </form>`);
  $('form').onsubmit = e => {
    e.preventDefault();
    const name = $('form input').value.trim();
    const next = sources.filter(x => x !== s);
    next.splice(Number($('form select')?.value || 0),0,{...s,name});
    if (name) storeSources(next);
  };
  $('#remove').onclick = () => {
    if (confirm(`从书架移除「${s.name}」？已收藏的文章会保留。`)) storeSources(sources.filter(x => x !== s));
  };
}
function exportList() {
  const data = exportOPML(sources);
  const a = document.createElement('a');
  a.download = 'Folio.opml';
  a.href = URL.createObjectURL(new Blob([data],{type:'text/xml'}));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
}

document.addEventListener('load', e => {
  const img = e.target;
  if (img.matches?.('.lead .story img')) {
    img.parentElement.style.setProperty('--art', 'url(' + JSON.stringify(img.currentSrc) + ')');
  }
}, true);

document.addEventListener('error', e => {
  if (!e.target.matches?.('.story img,.reading img,.source img')) return;
  e.target.remove();
}, true);

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const { tab, source, action, open, edit:idx, index } = b.dataset;
  if (b.closest('#menu')) $('#menu').hidePopover();
  if (b.closest('#typeset')) {
    const size = b.dataset.size == null ? get('size',1) : +b.dataset.size;
    const serif = b.dataset.serif == null ? get('serif',false) : b.dataset.serif === 'true';
    save('size',size);
    save('serif',serif);
    typography(size,serif);
    return;
  }
  if (tab) return go(tab);
  if (source != null) return go(null,sources[source]);
  if (open != null) return openStory(+open);
  if (idx != null) return edit(+idx);
  switch (action) {
    case 'add': addSource(); break;
    case 'export': exportList(); break;
    case 'close': panel.close(); break;
    case 'theme': {
      const dark = document.documentElement.dataset.theme !== 'dark';
      theme(dark); save('dark',dark); break;
    }
    case 'search': go('搜索'); break;
    case 'refresh': refresh(); break;
    case 'prev': case 'next': {
      const select = $('select');
      openIssue(select.options[select.selectedIndex + (action === 'prev' ? 1 : -1)].value);
      break;
    }
    case 'compact': compact = !compact; save('compact',compact); render(); break;
    case 'rss':
      dialog(`<div class="line"><h2>订阅 AI Daily</h2>${closeBtn}</div>
        <p>RSS · 每天一期，含全文</p><input readonly value="${new URL('feed.xml',base)}">
        <p>JSON Feed · 每篇一条，含板块信息</p><input readonly value="${daily}">
        <p class="note">点按地址即可复制</p>`);
      panel.querySelectorAll('input').forEach(el => el.onclick = async () => {
        el.select();
        try { await navigator.clipboard.writeText(el.value); toast('已复制地址'); }
        catch { toast('已选中，请手动复制'); }
      });
      break;
    case 'type': {
      const settings = $('#typeset');
      settings.hidden = !settings.hidden;
      b.setAttribute('aria-expanded', !settings.hidden);
      break;
    }
    case 'back': openStory(current-1); break;
    case 'forward': openStory(current+1); break;
    case 'bookmark': {
      const a = rows[index];
      const on = !isSaved(a);
      const next = on ? [a,...saved] : saved.filter(x => x.id !== a.id);
      if (!save('saved',next)) return;
      saved = next;
      if (view === '收藏' && !panel.open) render();
      else document.querySelectorAll(`[data-index="${index}"]`).forEach(el => {
        el.title = on ? '取消收藏' : '收藏';
        el.setAttribute('aria-label',el.title);
        el.setAttribute('aria-pressed',on);
      });
      break;
    }
  }
});
document.addEventListener('keydown', e => {
  if (panel.open) {
    if (panel.className !== 'detail' || e.target.matches('audio,video')) return;
    if (e.key === 'ArrowLeft' && current > 0) openStory(current-1);
    if (e.key === 'ArrowRight' && current < rows.length-1) openStory(current+1);
  } else if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault(); go('搜索');
  } else if (e.key === 'Escape' && view === '搜索') go('首页');
});
history.replaceState({view, selected, date}, '', location.href);
navigation();
refresh(true);
