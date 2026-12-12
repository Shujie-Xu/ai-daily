// Portable render model. Adapters supply JSON Feed items with plain text and resolved URLs.
function link(url) {
  return typeof url === 'string' && /^https?:\/\/[^\s/]+/i.test(url) ? url : '';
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

export function normalize(feed, source) {
  if (!Array.isArray(feed.items) || !feed.title) throw Error('缺少订阅标题或条目');
  const title = String(feed.title);
  const items = feed.items.map(item => {
    const url = link(item.url || item.external_url);
    const ext = item._edition || {};
    const time = Date.parse(item.date_published || item.date_modified);
    const body = String(item.content_text || item.summary || '');
    const attachments = Array.isArray(item.attachments) ? item.attachments : [];
    const media = attachments.filter(a => link(a?.url) && /^(audio|video|image)\//.test(a.mime_type))
      .map(a => ({ type:a.mime_type.split('/')[0], url:a.url }));
    if (link(item.image) && !media.some(a => a.url === item.image)) media.unshift({ type:'image', url:item.image });
    return {
      id: JSON.stringify([source, item.id || url || [item.title, time]]),
      url, title: String(item.title || body.slice(0, 80) || '无标题'), source, publisher: title,
      time: Number.isFinite(time) ? time : 0,
      date: /^\d{4}-\d\d-\d\d$/.test(ext.date) && Number.isFinite(Date.parse(ext.date)) ? ext.date : '',
      section: String(ext.section || ''), category: String(ext.category || item.tags?.[0] || ''),
      summary: String(item.summary || body), body, context: String(ext.context || ''), media,
    };
  });
  return { title, items };
}

export function article(item) {
  const blocks = [...item.media];
  for (const text of paragraphs(item.body)) blocks.push({ type:'paragraph', text });
  if (item.context) blocks.push({ type:'context', text:item.context });
  if (item.url) blocks.push({ type:'source', url:item.url });
  return { title:item.title, blocks };
}

export function layout(items, { mode = 'timeline', date, query = '' } = {}) {
  const issues = [...new Set(items.map(a => a.date).filter(Boolean))].sort().reverse();
  const edition = mode === 'edition';
  const active = edition ? date || issues[0] : undefined;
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
  return { issues, date:active, sections };
}
