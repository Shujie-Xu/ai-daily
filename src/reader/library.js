import { parseSubscription, exportOPML } from '../core.mjs';
import { channels } from '../channels.mjs';

export const brand = document.querySelector('meta[name=application-name]').content;
export const daily = document.querySelector('link[type="application/feed+json"]').href;
export const synced = document.documentElement.hasAttribute('data-sync');
export const publications = channels.map(({name,url,key})=>({
  name, url:synced ? new URL('../'+key+'.json',location.href).href : url,
}));
export const archive = {url:daily,name:'AI Daily · 存档'};
export const format = (time, opts) => new Date(time).toLocaleDateString('zh-CN', opts);
export const stamp = a => a?.date ? a.date+'T12:00:00' : a?.time;
export const photo = a => http(a.image ?? a.media?.find(m => m.type === 'image')?.url);
export const summary = a => a.date ? a.summary.replace(/\*\*/g,'') : a.summary;
export const get = (key, fallback) => JSON.parse(localStorage.getItem('folio.' + key) || 'null') ?? fallback;
export function save(key, value) {
  try {
    localStorage.setItem('folio.' + key, JSON.stringify(value));
    return true;
  } catch { window.alert('本机存储空间不足，未保存'); return false; }
}

export const host = url => http(url) ? new URL(url).hostname.replace(/^www\./,'') : '';

export function http(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return '';
}

export function originalImage(img) {
  if (!synced) return false;
  const src = new URL(img.src);
  if (src.origin!==location.origin || src.pathname!=='/image') return false;
  const original = http(src.searchParams.get('url'));
  if (!original || new URL(original).origin===location.origin) return false;
  img.src = original;
  return true;
}

export function language(text) {
  if (/\p{Script=Han}/u.test(text)) return 'zh-CN';
  if (/[A-Za-z]/.test(text) && !/[^\p{Script=Latin}\p{N}\p{P}\p{Z}\p{S}\s]/u.test(text)) return 'en';
}

const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const words = Intl.Segmenter && new Intl.Segmenter('zh', {granularity:'word'});
export function headline(title) {
  if (!words || !/\p{Script=Han}/u.test(title)) return esc(title);
  const runs = title.split(/(\p{Script=Han}+|[a-z0-9]+(?:[. +-][a-z0-9]+)*)/giu);
  return runs.map((run,i) => {
    if (i%2===0) return !run && i>0 && i<runs.length-1 ? ' ' : esc(run);
    if (/\p{Script=Han}/u.test(run)) {
      return '<span class="han">' + Array.from(words.segment(run), w => w.segment).join('<wbr>') + '</span>';
    }
    return run.length <= 18 ? '<span class="term">' + run + '</span>' : run;
  }).join('');
}

export function errorMessage(e) {
  return e instanceof TypeError ? '连接失败，源站可能限制跨域访问。可下载 XML 或 JSON 后导入。' : e.message;
}
export async function readFeed(source, file) {
  if (file) return parseSubscription(await file.text(), source);
  const response = await fetch(source, {credentials:'omit', cache:'no-cache', signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error(`订阅请求失败（HTTP ${response.status}）`);
  const text = await response.text();
  const feed = parseSubscription(text, source, response.url);
  if (synced && publications.some(p=>p.url===source)) {
    const stamp = Date.parse(response.headers.get('Last-Modified'));
    if (stamp) feed.synced = stamp;
    const cache = url => new URL('/image?url='+encodeURIComponent(url),location.href).href;
    for (const item of feed.items) {
      if (item.image) item.image = cache(item.image);
      for (const m of item.media) if (m.type==='image') m.url = cache(m.url);
    }
  }
  if (feed.format === 'opml') throw Error('请用文件导入 OPML 订阅列表');
  return feed;
}

export function exportList(sources) {
  const data = exportOPML(sources, brand);
  const a = document.createElement('a');
  a.download = brand + '.opml';
  a.href = URL.createObjectURL(new Blob([data],{type:'text/xml'}));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
}
