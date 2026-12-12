import { normalize } from '../core.mjs';

export function http(value, base) {
  if (!value) return '';
  try {
    const url = new URL(value, base);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return '';
}

function plain(html) {
  const t = document.createElement('template');
  t.innerHTML = String(html || '').replace(/<br\s*\/?>|<\/(?:p|div|li|h\d)>/gi, '\n');
  t.content.querySelectorAll('script,style').forEach(el => el.remove());
  return t.content.textContent.trim().replace(/\n{3,}/g, '\n\n');
}

function xmlFeed(text) {
  if (/<!DOCTYPE/i.test(text)) throw Error('请使用不含 DTD 的订阅文件');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const root = doc.documentElement;
  const node = (el, name) => Array.from(el.children).find(c => c.localName === name);
  const get = (el, name) => node(el, name)?.textContent.trim() || '';
  const channel = node(root, 'channel') || root;
  const atom = root.localName === 'feed';
  if (!atom && !['rss', 'RDF'].includes(root.localName)) throw Error('无法识别此订阅，请检查 RSS、Atom 或 JSON Feed 地址');
  const items = Array.from(doc.getElementsByTagNameNS('*', atom ? 'entry' : 'item'), el => {
    const links = Array.from(el.children).filter(c => c.localName === 'link');
    const link = links.find(c => !c.hasAttribute('rel') || c.getAttribute('rel') === 'alternate');
    const media = node(el, 'enclosure') || links.find(c => c.getAttribute('rel') === 'enclosure');
    const summary = plain(get(el, 'description') || get(el, 'summary'));
    return {
      id: get(el, 'guid') || get(el, 'id'), title: get(el, 'title'),
      url: link?.getAttribute('href') || link?.textContent.trim(),
      date_published: get(el, 'pubDate') || get(el, 'published') || get(el, 'updated') || get(el, 'date'),
      content_text: plain(get(el, 'encoded') || get(el, 'content')) || summary, summary,
      tags: [get(el, 'category') || node(el, 'category')?.getAttribute('term')],
      attachments: media && [{ url: media.getAttribute('url') || media.getAttribute('href'), mime_type: media.getAttribute('type') }],
    };
  });
  return { title: get(channel, 'title'), items };
}


export async function readFeed(source, file) {
  let text, base;
  if (file) text = await file.text();
  else {
    const response = await fetch(source, { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error(`订阅请求失败（HTTP ${response.status}）`);
    text = await response.text();
    base = response.url;
  }
  const feed = text.trimStart().startsWith('{') ? JSON.parse(text) : xmlFeed(text);
  if (Array.isArray(feed.items)) {
    for (const item of feed.items) {
      item.url = http(item.url || item.external_url, base);
      delete item.external_url;
      item.image = http(item.image, base);
      if (!item.content_text && item.content_html) item.content_text = plain(item.content_html);
      if (Array.isArray(item.attachments)) {
        for (const a of item.attachments) a.url = http(a.url, base);
      }
    }
  }
  return normalize(feed, source);
}
