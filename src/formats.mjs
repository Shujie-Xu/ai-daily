import resolve from '@jridgewell/resolve-uri';
import { DOMParser } from '@xmldom/xmldom';
import { Parser } from 'htmlparser2';

export function http(value, base = '') {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  if (!url || /[\\\x00-\x1f]/.test(url)) return '';
  if (/^[a-z][\w+.-]*:/i.test(url) && !/^https?:\/\//i.test(url)) return '';
  const absolute = /^https?:\/\//i.test(url) ? url : resolve(url, base);
  const match = /^https?:\/\/(?:\[[\da-f:]+\]|[^\s/?#@:\[\]]+)(?::(\d+))?(?:[/?#]|$)/i.exec(absolute);
  return match && !(Number(match[1]) > 65535) ? absolute : '';
}

export function plain(html) {
  let text = '', hidden = 0;
  const skip = name => ['script', 'style', 'template'].includes(name);
  new Parser({
    onopentag(name) { if (skip(name)) hidden++; },
    ontext(value) { if (!hidden) text += value; },
    onclosetag(name) {
      if (skip(name)) hidden--;
      if (!hidden && /^(br|p|div|li|blockquote|h[1-6])$/.test(name)) text += '\n';
    },
  }).end(html);
  return text.trim().replace(/\n{3,}/g, '\n\n');
}

const children = (el, name) => Array.from(el.children).filter(c => c.localName === name);
const child = (el, name) => children(el, name)[0];
const text = el => el?.textContent.trim() || '';
const get = (el, name) => text(child(el, name));
const withBase = (el, base) => http(el.getAttribute('xml:base'), base) || base;

function content(el, atom) {
  if (!el) return '';
  const type = el.getAttribute('type');
  if (type === 'xhtml') return plain(el.toString());
  return atom && type !== 'html' ? text(el) : plain(text(el));
}

function entry(el, atom, base) {
  base = withBase(el, base);
  const links = children(el, 'link');
  const link = links.find(c => !c.getAttribute('rel') || c.getAttribute('rel') === 'alternate');
  const media = [...children(el, 'enclosure'), ...links.filter(c => c.getAttribute('rel') === 'enclosure')];
  const summary = content(child(el, atom ? 'summary' : 'description'), atom);
  return {
    id: get(el, 'guid') || get(el, 'id'),
    title: atom ? content(child(el, 'title'), true) : get(el, 'title'),
    url: link && http(link.getAttribute('href') || text(link), withBase(link, base)),
    date_published: get(el, 'pubDate') || get(el, 'published') || get(el, 'updated') || get(el, 'date'),
    content_text: content(child(el, 'encoded') || child(el, 'content'), atom) || summary,
    summary, tags: [get(el, 'category') || child(el, 'category')?.getAttribute('term')],
    attachments: media.map(c => ({
      url: http(c.getAttribute('url') || c.getAttribute('href'), withBase(c, base)),
      mime_type: c.getAttribute('type'),
    })),
  };
}

export function decode(input, base) {
  const data = input.trimStart();
  if (data.startsWith('{')) return { format:'json', feed:JSON.parse(data) };
  if (/<!DOCTYPE/i.test(data)) throw Error('请使用不含 DTD 的订阅文件');
  const parser = new DOMParser({ onError() { throw Error('订阅 XML 格式错误'); } });
  const root = parser.parseFromString(data, 'application/xml').documentElement;
  if (root.localName === 'opml') {
    const sources = new Map();
    for (const el of Array.from(root.getElementsByTagName('outline'))) {
      const url = http(el.getAttribute('xmlUrl'));
      if (url) sources.set(url, {url, name:el.getAttribute('text') || el.getAttribute('title') || url});
    }
    return { format:'opml', sources:[...sources.values()] };
  }
  const atom = root.localName === 'feed';
  if (!atom && !['rss', 'RDF'].includes(root.localName)) throw Error('无法识别此订阅格式');
  const channel = atom ? root : child(root, 'channel');
  if (!channel) throw Error('RSS 缺少 channel');
  const container = root.localName === 'RDF' ? root : channel;
  const origin = withBase(root, base);
  const parent = container === root ? origin : withBase(container, origin);
  const items = children(container, atom ? 'entry' : 'item').map(el => entry(el, atom, parent));
  const title = atom ? content(child(channel, 'title'), true) : get(channel, 'title');
  return {format:atom ? 'atom' : 'rss', feed:{title, items}};
}

export function exportOPML(sources) {
  const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const entries = sources.filter(s => http(s.url)).map(s =>
    `<outline type="rss" text="${escape(s.name)}" xmlUrl="${escape(s.url)}"/>`);
  return `<?xml version="1.0" encoding="utf-8"?><opml version="2.0"><head><title>Folio</title></head><body>${entries.join('')}</body></opml>`;
}
