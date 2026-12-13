import test from 'node:test';
import { publicImage, snapshot } from './channels.mjs';
import { extractArticle } from './fetch/parallel.js';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { normalize, layout, latest, article, parseSubscription, exportOPML, edition } from './core.mjs';

const date = '2026-01-01';
const { items } = normalize({ title: 'Weekly', items: [
  { id: 'a', title: 'Opening', content_text: 'One\nTwo', date_published: date,
    _edition: { date, section: 'News', context: 'Notes' },
    url: 'https://example.org/a', attachments: [{ mime_type: 'audio/mpeg', url: 'https://example.org/a.mp3' }] },
  { id: 'b', title: 'Later', date_published: '2026-01-01T12:00:00Z', _edition: { date, section: 'Review' } },
  { id: 'c', title: 'Update', date_published: '2026-01-02', url: 'javascript:void(0)' },
] }, 'weekly');

test('timeline sorts by time without changing publisher order', () => {
  const timeline = layout(items);
  assert.deepEqual(timeline.sections.flatMap(s => s.items), [items[2], items[1], items[0]]);
  const issue = layout(items, { mode: 'edition' });
  assert.equal(issue.date, date);
  assert.deepEqual(issue.sections.map(s => s.key), ['News', 'Review']);
  assert.deepEqual(issue.sections.flatMap(s => s.items), items.slice(0, 2));
  assert.deepEqual(layout(items, { query: 'OPEN' }).sections[0].items, [items[0]]);
});

test('article blocks survive a JSON round trip and omit unsupported links', () => {
  const result = article(JSON.parse(JSON.stringify(items[0])));
  assert.deepEqual(result.blocks.map(b => b.type), ['audio', 'paragraph', 'paragraph', 'context', 'source']);
  assert.equal(article(items[2]).blocks.length, 0);
});

const source = 'https://news.example/feed.xml';

test('RSS keeps the full text, sections and attachments without markup', () => {
  const feed = parseSubscription(`<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
    <title>Morning</title><item><guid>a</guid><link>/a</link>
    <description>Short</description><content:encoded><![CDATA[<p>A &amp; B</p><script>ignore</script><p>C</p>]]></content:encoded>
    <enclosure url="a.mp3" type="audio/mpeg"/></item></channel></rss>`, source);
  assert.equal(feed.format, 'rss');
  const [item] = feed.items;
  assert.equal(item.url, 'https://news.example/a');
  assert.equal(item.summary, 'Short');
  assert.equal(item.body, 'A & B\nC');
  assert.deepEqual(item.media, [{type:'audio', url:'https://news.example/a.mp3'}]);
});

test('Atom resolves xml:base, keeps literal text, and reads multiple enclosures', () => {
  const feed = parseSubscription(`<feed xmlns="http://www.w3.org/2005/Atom" xml:base="posts/">
    <title>Updates</title><entry xml:base="2026/"><title>Text &lt;b&gt;</title>
    <link href="first"/><link rel="enclosure" href="../cover.png" type="image/png"/>
    <link rel="enclosure" href="read.mp3" type="audio/mpeg"/>
    <content type="html">&lt;p&gt;One&lt;br&gt;Two&lt;/p&gt;</content></entry></feed>`, source, 'https://cdn.example/feed');
  assert.equal(feed.format, 'atom');
  const [item] = feed.items;
  assert.equal(item.title, 'Text <b>');
  assert.equal(item.body, 'One\nTwo');
  assert.equal(item.url, 'https://cdn.example/posts/2026/first');
  assert.deepEqual(item.media.map(a => a.url), ['https://cdn.example/posts/cover.png','https://cdn.example/posts/2026/read.mp3']);
});

test('JSON Feed supports edition v1, ignores unknown versions and invalid dates', () => {
  const items = edition({date,articles:[{title:'A long headline：subtitle here', heat:5, url:source, audio_url:'audio.mp3'}]}, source);
  items.push({id:'b', _edition:{version:2, date}}, {id:'c', _edition:{date:'2026-02-30'},
    url:'javascript:alert(0)', content_html:'<style>ignore</style>Text', attachments:[null]});
  const feed = parseSubscription(JSON.stringify({title:'Daily', items}), source);
  const plan = layout(feed.items, {mode:'edition'});
  assert.deepEqual(plan.issues, [date]);
  assert.equal(plan.leadId, feed.items[0].id);
  assert.equal(plan.sections[0].items.length, 1);
  assert.equal(feed.items[0].headline, 'A long headline');
  assert.equal(feed.items[0].subhead, 'subtitle here');
  assert.equal(article(feed.items[0]).title, items[0].title);
  assert.equal(feed.items[2].body, 'Text');
  assert.equal(feed.items[2].url, '');
  assert.equal(layout(feed.items).sections.flatMap(s => s.items).length, 3);
});

test('OPML round trips names and addresses, deduplicates, and excludes local files', () => {
  const entry = {name:'A & "B"', url:source+'?a=1&b=2'};
  const xml = exportOPML([entry, entry, {name:'Snapshot',url:'local:feed.xml'}], 'A & B');
  assert.match(xml, /<title>A &amp; B<\/title>/);
  assert.deepEqual(parseSubscription(xml, 'file'), {format:'opml',sources:[entry]});
});

test('invalid XML, DTDs and broken feeds fail during parsing', () => {
  for (const raw of ['<!DOCTYPE rss><rss/>','<feed><title>x</feed>', '<html/>','{"title":"x","items":[null]}']) {
    assert.throws(() => parseSubscription(raw, source));
  }
});

test('standalone bundle works without browser or Node globals', async () => {
  const result = await build({
    entryPoints:['src/core.mjs'], bundle:true, format:'iife', globalName:'Folio',
    platform:'neutral', mainFields:['module','main'], target:'es2020', write:false,
  });
  const core = runInNewContext(result.outputFiles[0].text + ';Folio');
  const feed = core.parseSubscription('<rss><channel><title>A</title><item><description>Hello</description></item></channel></rss>', source);
  const item = core.layout(feed.items).sections[0].items[0];
  assert.equal(core.article(item).blocks[0].text, 'Hello');
});

test('only entry images qualify, with Media RSS originals ahead of thumbnails', () => {
  const { items } = parseSubscription(`<rss xmlns:m="http://search.yahoo.com/mrss/"><channel>
    <title>News</title><image><url>https://news.example/logo.png</url></image>
    <item><title>Text</title><description><![CDATA[<img width="1" src="pixel.gif">News]]></description></item>
    <item><title>Photo</title><m:group xml:base="gallery/">
      <m:thumbnail url="small.jpg"/><m:content medium="image" url="large.jpg"/>
    </m:group><description>Caption</description></item>
    <item><title>Thumb</title><m:thumbnail url="thumbnail.png"/></item>
    <item><title>Audio</title><m:content medium="audio" url="track.mp3"/></item>
  </channel></rss>`, source);
  assert.deepEqual(items.map(i => i.image), ['', 'https://news.example/gallery/large.jpg', 'https://news.example/thumbnail.png', '']);
  assert.equal(items[0].media.length, 0);
  assert.equal(items[1].media.length, 1);
});

test('inline photography keeps its place, caption and alt text across a JSON bridge', () => {
  const html = '<p>Before</p><img src="photo.jpg" alt="Harbor"><p>After</p><img src="javascript:foo">';
  const feeds = [
    `<rss><channel><title>A</title><item><description><![CDATA[${html}]]></description></item></channel></rss>`,
    `<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title><entry><content type="html"><![CDATA[${html}]]></content></entry></feed>`,
    JSON.stringify({title:'A',items:[{image:'photo.jpg',content_html:html,attachments:[{url:'photo.jpg',mime_type:'image/jpeg'}]}]}),
  ];
  for (const raw of feeds) {
    const [item] = parseSubscription(raw, source).items;
    assert.equal(item.image, 'https://news.example/photo.jpg');
    const { blocks } = article(JSON.parse(JSON.stringify(item)));
    assert.deepEqual(blocks.map(b => b.type), ['paragraph','image','paragraph']);
    assert.equal(blocks[1].alt, 'Harbor');
    assert.equal(blocks[2].text, 'After');
  }
});

test('secondary stories retain their full titles alongside edition headings', () => {
  const title = 'Zoox联合创始人推出变形配送机器人Roobot：主打零配送费商业模式';
  const articles = [{title:'Lead'}, {title}];
  const {items} = normalize({title:'Daily', items:edition({date, articles},source)}, source);
  const story = items[1];
  assert.equal(story.subhead, '主打零配送费商业模式');
  assert.equal(story.headline + '：' + story.subhead, title);
  assert.equal(article(story).title, title);
});

test('daily editions pass through only the corresponding article image', () => {
  const articles = [{title:'A',image:'https://news.example/a.jpg'}, {title:'B'}, {title:'C',image:'data:image/jpeg,foo'}];
  const items = edition({date,articles},source);
  assert.deepEqual(items.map(a => a.image), [articles[0].image,undefined,undefined]);
});

test('home shows one publication per source independently of the issue being read', () => {
  const older = {...items[0], id:'old', date:'2025-12-20'};
  const all = [older, ...items];
  assert.equal(layout(all, {mode:'edition', date:older.date}).sections[0].items[0], older);
  const page = latest(all);
  assert.equal(page.date, date);
  assert.equal(page.leadId, items[0].id);
  assert.deepEqual(page.sections.flatMap(s => s.items), items.slice(0,2));
  assert.equal(page.issues, undefined);
});

test('home selects only the newest undivided entry, using source order for ties', () => {
  const entries = items.map(item => ({...item, date:''}));
  assert.deepEqual(latest(entries).sections[0].items, [entries[2]]);
  assert.equal(layout(entries).sections.flatMap(s => s.items).length, 3);
  assert.equal(latest(entries.map(a => ({...a, time:0}))).leadId, entries[0].id);
  assert.deepEqual(latest([]).sections, []);
});

test('the daily publisher accepts only an article’s own declared image', () => {
  const url = 'https://journal.example/post';
  const photo = (image, page = url, type = 'article') => extractArticle(
    `<meta property="og:type" content="${type}"><link rel="canonical" href="${page}">
    <meta property="og:image" content="${image}"><article>Text from the original story.</article>`, url);
  assert.deepEqual(photo('/news/shot.jpg', url+'/'), {
    text: 'Text from the original story.', image:'https://journal.example/news/shot.jpg',
  });
  assert.equal(photo('/news/shot.jpg', url+'-other').image, undefined);
  assert.equal(photo('/news/shot.jpg', url, 'website').image, undefined);
  for (const src of ['/arxiv-logo-fb.png', 'https://[', 'javascript:alert(1)', '']) {
    assert.equal(photo(src).image, undefined);
  }
});

test('synced articles keep original words, URLs and ordered inline pictures', () => {
  const original = normalize({title:'新闻', items:[{
    title:'模型 A & B', url:'https://example.org/one', date_published:date,
    content_html:'<p>一 &amp; 二</p><img alt="&quot;图&quot;" src="/1.jpg"><p>三</p><img src="/2.jpg"><script>bad()</script><p>四</p>',
  }]},source).items[0];
  const feed = snapshot('新闻',[original]);
  assert.ok(!feed.items[0].content_html.includes('bad()'));
  const [copy] = parseSubscription(JSON.stringify(feed),source).items;
  assert.deepEqual(article(copy),article(original));
  assert.equal(copy.body,original.body);
  assert.equal(copy.url,original.url);
});

test('sync updates a URL in place, keeps history bounded and refuses empty snapshots', () => {
  const batch = Array.from({length:65},(_,i)=>({...items[0],url:'https://example.org/'+i,time:items[0].time+i}));
  const first = snapshot('新闻',batch);
  assert.equal(first.items.length,60);
  assert.equal(first.items.at(-1).url,batch[5].url);
  const second = snapshot('新闻',[{...batch.at(-1),body:'更新原文'}],first.items);
  assert.equal(second.items.length,60);
  assert.equal(second.items[0].content_html,'更新原文');
  assert.equal(second.items[0].image,undefined);
  assert.throws(()=>snapshot('新闻',[],first.items));
});

test('public snapshots are stable across polls and use publisher image URLs', () => {
  const first = snapshot('新闻',items);
  assert.equal(JSON.stringify(snapshot('新闻',items,first.items)),JSON.stringify(first));
  const src = 'https://mmbiz.qpic.cn/a/0?wx_fmt=png&x=1';
  const proxy = 'https://wechat2rss.xlab.app/img-proxy/?u=';
  assert.equal(publicImage(proxy+encodeURIComponent(src)),src);
  assert.equal(publicImage(proxy+'https://other.example/x'),proxy+'https://other.example/x');
  assert.equal(publicImage('https://i.qbitai.com/wp-content/a.png'),'https://www.qbitai.com/wp-content/a.png');
  assert.equal(publicImage('https://other.example/image.jpg'),'https://other.example/image.jpg');
});
