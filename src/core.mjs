import { decode, embedded, http, readHTML } from './formats.mjs';
export { exportOPML } from './formats.mjs';
export { edition } from './edition.mjs';

export function parseSubscription(input, source, base = source) {
  const data = decode(input, http(base));
  if (data.format === 'opml') return data;
  return { format:data.format, ...normalize(data.feed, source, http(base)) };
}

function issueDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)) return '';
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date) ? date : '';
}

function paragraphs(text) {
  const result = [];
  for (const line of text.split(/\n+/)) {
    let start = 0;
    for (const match of line.matchAll(/[。！？](?![”」』])/g)) {
      if (match.index - start < 120 || line.length - match.index < 50) continue;
      result.push(line.slice(start, match.index + 1));
      start = match.index + 1;
    }
    if (line.slice(start).trim()) result.push(line.slice(start).trim());
  }
  return result;
}

export function normalize(feed, source, base = http(source)) {
  if (!Array.isArray(feed?.items) || typeof feed.title !== 'string' || !feed.title.trim()) throw Error('缺少订阅标题或条目');
  const title = feed.title.trim();
  const items = feed.items.map(item => {
    if (!item || typeof item !== 'object') throw Error('订阅条目格式错误');
    const url = http(item.url, base) || http(item.external_url, base);
    const ext = (item._edition?.version ?? 1) === 1 ? item._edition || {} : {};
    const time = Date.parse(item.date_published || item.date_modified);
    const html = item.content_html && readHTML(String(item.content_html), base);
    const body = String(item.content_text || html?.text || item.summary || '');
    const inline = item[embedded] || (item.content_text ? [] : html?.images) || [];
    const attachments = Array.isArray(item.attachments) ? item.attachments : [];
    const media = [];
    const seen = new Set(inline.map(m => m.url));
    function add(type, url) {
      if (!type || !url || seen.has(url)) return;
      media.push({type, url});
      seen.add(url);
    }
    const primary = http(item.image, base);
    add('image', primary);
    for (const a of attachments) {
      const type = /^(audio|video|image)\//i.exec(a?.mime_type)?.[1].toLowerCase();
      add(type, http(a?.url, base));
    }
    media.push(...inline);
    if (!media.some(m => m.type === 'image')) add('image', html?.images[0]?.url || http(item.thumbnail, base));
    const image = primary || media.find(m => m.type === 'image')?.url || '';
    return {
      id: JSON.stringify([source, item.id || url || [item.title, time]]),
      url, title: String(item.title || body.slice(0, 80) || '无标题'), source, publisher: title,
      time: Number.isFinite(time) ? time : 0,
      date: issueDate(ext.date),
      headline: String(ext.headline || ''), subhead: String(ext.subhead || ''),
      section: String(ext.section || ''), category: String(ext.category || item.tags?.[0] || ''),
      summary: String(item.summary || body), body, context: String(ext.context || ''), image, media,
    };
  });
  return { title, items };
}

export function article(item) {
  const blocks = [];
  let start = 0;
  function appendText(end) {
    for (const text of paragraphs(item.body.slice(start, end))) blocks.push({ type:'paragraph', text });
    start = end;
  }
  for (const {offset, ...block} of item.media) {
    if (offset != null) appendText(offset);
    blocks.push(block);
  }
  appendText(item.body.length);
  if (item.context) blocks.push({ type:'context', text:item.context });
  if (item.url) blocks.push({ type:'source', url:item.url });
  return { title:item.title, blocks };
}

// A single subscription contributes one publication to the home page.
export function latest(items) {
  if (items.some(item => item.date)) {
    const { date, leadId, sections } = layout(items, {mode:'edition'});
    return {date, leadId, sections};
  }
  const first = items.reduce((a, b) => !a || b.time > a.time ? b : a, null);
  return { date:'', leadId:first?.id || '', sections:first ? [{key:'', items:[first]}] : [] };
}

export function layout(items, { mode = 'timeline', date, query = '' } = {}) {
  const issues = [...new Set(items.map(a => a.date).filter(Boolean))].sort().reverse();
  const edition = mode === 'edition';
  const active = edition ? (issues.includes(date) ? date : issues[0]) : undefined;
  const q = query.trim().toLowerCase();
  const visible = items.filter(a => (!edition || (active && a.date === active)) &&
    (!q || [a.title,a.body,a.category,a.publisher,a.summary].join(' ').toLowerCase().includes(q)));
  if (mode === 'timeline') visible.sort((a,b) => b.time - a.time);

  const sections = [];
  for (const item of visible) {
    const key = edition ? item.section : item.date || (item.time ? new Date(item.time).toISOString().slice(0,10) : '');
    if (!sections.length || sections[sections.length - 1].key !== key) sections.push({key, items:[]});
    sections[sections.length - 1].items.push(item);
  }
  return { issues, date:active || '', leadId:edition && visible.length ? visible[0].id : '', sections };
}
