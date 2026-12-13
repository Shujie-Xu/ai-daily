export const channels = [
  { key:'jiqizhixin', name:'机器之心', url:'https://wechat2rss.xlab.app/feed/51e92aad2728acdd1fda7314be32b16639353001.xml' },
  { key:'qbitai', name:'量子位', url:'https://wechat2rss.xlab.app/feed/7131b577c61365cb47e81000738c10d872685908.xml', site:'https://www.qbitai.com' },
  { key:'aiera', name:'新智元', url:'https://wechat2rss.xlab.app/feed/ede30346413ea70dbef5d485ea5cbb95cca446e7.xml', site:'https://aiera.com.cn' },
  { key:'leiphone', name:'雷峰网', url:'https://www.leiphone.com/feed' },
];

export const syncInterval = 15 * 60 * 1000;

export function publicImage(src) {
  if (src.startsWith('https://wechat2rss.xlab.app/img-proxy/')) {
    const original = new URL(src).searchParams.get('u');
    if (original?.startsWith('https://mmbiz.qpic.cn/')) return original;
  }
  return src.replace('https://i.qbitai.com/wp-content/', 'https://www.qbitai.com/wp-content/');
}

const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

// Only emit text and the article's inline images. Never serve publisher scripts or page markup.
function feedItem(a) {
  let content = '', offset = 0;
  const images = a.media.filter(m => m.type==='image');
  for (const m of images) {
    const at = m.offset ?? 0;
    content += escape(a.body.slice(offset,at)).replaceAll('\n','<br>') + '<img src="' + escape(m.url) + '" alt="' + escape(m.alt || '') + '">';
    offset = at;
  }
  return {
    id:a.url, url:a.url, title:a.title, date_published:new Date(a.time).toISOString(),
    content_html:content + escape(a.body.slice(offset)).replaceAll('\n','<br>'), image:a.image || undefined,
    summary:a.summary !== a.body ? a.summary : undefined, tags:a.category ? [a.category] : [],
  };
}

export function snapshot(title, articles, previous = []) {
  const latest = articles.filter(a => a.url && a.time && a.body.trim()).map(feedItem);
  if (!latest.length) throw Error('No readable articles');
  const merged = new Map();
  for (const a of [...latest,...previous]) if (!merged.has(a.url)) merged.set(a.url,a);
  const items = [...merged.values()].sort((a,b)=>b.date_published.localeCompare(a.date_published)).slice(0,60);
  return {version:'https://jsonfeed.org/version/1.1',title,language:'zh-CN',items};
}
