import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { compile } from 'svelte/compiler';
import { edition } from '../edition.mjs';

const root = path.resolve(process.argv[2] || 'docs');
const base = 'https://shujie-xu.github.io/ai-daily/';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const write = (file, data) => fs.writeFileSync(path.join(root, file), data);
const escape = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function rssIssue(items) {
  const { date } = items[0]._edition;
  const link = base + 'reader/?date=' + date;
  let section, html = '';
  for (const item of items) {
    if (item._edition.section !== section) {
      section = item._edition.section;
      html += `<h2>${escape(section)}</h2>`;
    }
    const title = escape(item.title);
    const url = /^https?:\/\//i.test(item.url) ? item.url : link;
    html += `<h3><a href="${escape(url)}">${title}</a></h3>`;
    if (item.image) html += `<img src="${escape(item.image)}" alt=""/>`;
    html += `<p>${escape(item.content_text).replaceAll('\n', '<br/>')}</p>`;
    if (item._edition.context) html += `<blockquote>${escape(item._edition.context)}</blockquote>`;
  }
  return `<item>
    <title>AI Daily · ${date} ｜ ${escape(items[0].title)}</title>
    <link>${link}</link><guid isPermaLink="true">${link}</guid>
    <pubDate>${new Date(items[0].date_published).toUTCString()}</pubDate>
    <description>${escape(items.map(a => a.title).join(' · '))}</description>
    <content:encoded>${escape(html)}</content:encoded>
  </item>`;
}

const issues = JSON.parse(read('data/manifest.json')).filter(e => e.total && /^\d{4}-\d\d-\d\d$/.test(e.date))
  .slice(0, 14).map(e => edition(JSON.parse(read(`data/${e.date}.json`)), base)).filter(items => items.length);
if (!issues.length) throw new Error('没有可发布的日报');

write('feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
  <title>AI Daily</title><language>zh-CN</language>
  <link>${base}</link><description>每日 AI 新闻，一天一期，含全文和原文链接。</description>
  <atom:link href="${base}feed.xml" rel="self" type="application/rss+xml"/>
  ${issues.map(rssIssue).join('\n  ')}
</channel></rss>\n`);
write('feed.json', JSON.stringify({
  version: 'https://jsonfeed.org/version/1.1', title: 'AI Daily', language: 'zh-CN',
  home_page_url: base, feed_url: base + 'feed.json', items: issues.flat(),
}));
const reader = fileURLToPath(new URL('../reader/', import.meta.url));
fs.mkdirSync(path.join(root,'reader'), {recursive:true});
for (const name of ['index.html','style.css','mark.svg','touch.png']) {
  fs.copyFileSync(path.join(reader,name), path.join(root,'reader',name));
}
await build({
  entryPoints: [fileURLToPath(new URL('../core.mjs', import.meta.url))],
  outfile: path.join(root, 'core.mjs'), bundle:true, format:'esm', minify:true, target:'es2020',
});
await build({
  entryPoints:[path.join(reader,'app.js')], outfile:path.join(root,'reader/app.js'),
  bundle:true, format:'esm', minify:true, target:'es2020', conditions:['svelte'], external:['../core.mjs'],
  supported:{'template-literal':false},
  plugins:[{name:'svelte', setup(builder) {
    builder.onLoad({filter:/\.svelte$/}, ({path:filename}) => {
      const {js,warnings} = compile(fs.readFileSync(filename,'utf8'), {filename});
      for (const warning of warnings) console.warn(warning.toString());
      return {contents:js.code};
    });
  }}],
});

// Publish one consistent set of resources even when Pages caches each URL separately.
const versioned = file => path.basename(file) + '?v=' + createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex').slice(0,12);
write('reader/app.js', read('reader/app.js').replaceAll('../core.mjs', '../' + versioned('core.mjs')));
write('reader/index.html', read('reader/index.html').replace(/"(style\.css|app\.js|mark\.svg|touch\.png)"/g,
  (_, file) => '"' + versioned('reader/' + file) + '"'));

// Older publishing clients still send their own copy of the homepage.
const home = read('index.html');
if (!home.includes('href="reader/"')) {
  write('index.html', home.replace('</head>', `<link rel="alternate" type="application/rss+xml" title="AI Daily" href="feed.xml">
<link rel="alternate" type="application/feed+json" title="AI Daily" href="feed.json">
<style>.hdr a{font-size:13px;color:var(--t1);text-decoration:none;margin-right:18px}.hdr a:first-of-type{margin-left:auto}.hdr a:hover{text-decoration:underline}</style>
</head>`).replace('<button class="theme-toggle"', '<a href="reader/">阅读器</a><a href="feed.xml">RSS</a><button class="theme-toggle"'));
}
console.log(`Published ${issues.length} editions, ${issues.flat().length} stories`);
