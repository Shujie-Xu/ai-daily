import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { normalize, parseSubscription } from './core.mjs';
import { readHTML } from './formats.mjs';
import { channels, snapshot, syncInterval } from './channels.mjs';

const feeds = new Map();
const allowed = new Map();
const pending = new Map();
const hash = url => createHash('sha256').update(url).digest('hex');
const imageHosts = new Set(['wechat2rss.xlab.app','static.leiphone.com','aiera.com.cn','i.qbitai.com','www.qbitai.com','mp.toutiao.com']);

async function download(url, referer) {
  const response = await fetch(url, {
    redirect: referer ? 'error' : 'follow',
    headers: { ...(referer && { Referer:referer, Accept:'image/avif,image/webp,image/*,*/*;q=0.8' }), 'User-Agent':'Verso/1.0 (+https://shujie-xu.github.io/ai-daily/reader/)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error('HTTP ' + response.status);
  return response;
}

async function articles(channel) {
  if (!channel.site) {
    const response = await download(channel.url);
    return parseSubscription(await response.text(), channel.url, response.url).items;
  }
  const api = channel.site + '/wp-json/wp/v2/posts?per_page=20&_fields=id,link,title,date_gmt,content';
  const posts = await (await download(api)).json();
  const items = posts.filter(p => !p.content.protected && p.content.rendered && p.link).map(p => ({
    id: String(p.id), title: readHTML(p.title.rendered, p.link).text, url:p.link,
    date_published: p.date_gmt+'Z', content_html:p.content.rendered,
  }));
  return normalize({title:channel.name, items},channel.url,channel.site).items;
}

async function replace(path, data) {
  await writeFile(path+'.tmp',data);
  await rename(path+'.tmp',path);
}

async function update(channel) {
  const feed = snapshot(channel.name, await articles(channel), feeds.get(channel.key)?.items);
  await replace(channel.key+'.json', JSON.stringify(feed));
  feeds.set(channel.key,feed);
  indexImages();
  console.log(channel.name, feed.items.length, 'articles at',feed._synced);
}

function indexImages() {
  allowed.clear();
  for (const feed of feeds.values()) for (const a of feed.items) {
    for (const src of a._images) {
      const url = URL.parse(src);
      if (url?.protocol==='https:' && !url.port && !url.username && !url.password && imageHosts.has(url.hostname)) allowed.set(src,a.url);
    }
  }
}

async function image(src) {
  const path = 'images/'+hash(src);
  try { return await readFile(path); }
  catch (e) { if (e.code!=='ENOENT') throw e; }
  const source = new URL(src);
  const original = source.origin==='https://wechat2rss.xlab.app' && URL.parse(source.searchParams.get('u'));
  const target = original?.origin==='https://mmbiz.qpic.cn' && !original.username && !original.password ? original.href : src;
  const response = await download(target,allowed.get(src));
  const type = response.headers.get('content-type')?.split(';')[0] || '';
  if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) throw Error('Unsupported image');
  let length = 0;
  const chunks = [Buffer.from(type+'\n')];
  for await (const chunk of response.body) {
    if ((length+=chunk.length)>12*1024*1024) throw Error('Image too large');
    chunks.push(chunk);
  }
  if (!length) throw Error('Empty image');
  const data = Buffer.concat(chunks);
  await replace(path,data);
  return data;
}

function cached(src) {
  if (!pending.has(src)) pending.set(src,image(src).finally(()=>pending.delete(src)));
  return pending.get(src);
}

async function sync() {
  await Promise.all(channels.map(c=>update(c).catch(e=>console.error(c.name,e.message))));
  const existing = new Set(await readdir('images'));
  const keep = new Set(Array.from(allowed.keys(),hash));
  for (const file of existing) {
    if (/^[a-f0-9]{64}$/.test(file) && !keep.has(file)) await unlink('images/'+file);
  }

  // Cache covers first, then fill in the rest without delaying the next poll.
  const covers = [...feeds.values()].flatMap(f=>f.items.map(a=>a.image));
  const queue = [...new Set([...covers,...allowed.keys()])].filter(src=>allowed.has(src) && !existing.has(hash(src)));
  const deadline = Math.ceil(Date.now()/syncInterval)*syncInterval - 35000;
  let failed = 0;
  async function fill() {
    while (queue.length && Date.now()<deadline) {
      try { await cached(queue.shift()); }
      catch { failed++; }
    }
  }
  await Promise.all([fill(),fill()]);
  console.log('Images:',allowed.size,'referenced,',failed,'unavailable,',queue.length,'pending');
}

await mkdir('images',{recursive:true});
for (const c of channels) {
  try { feeds.set(c.key, JSON.parse(await readFile(c.key+'.json','utf8'))); }
  catch (e) { if (e.code!=='ENOENT') console.error(c.name,e.message); }
}
indexImages();

const files = new Map([
  ['/reader/','text/html; charset=utf-8'], ['/core.mjs','text/javascript'],
  ['/reader/app.js','text/javascript'], ['/reader/style.css','text/css'],
  ['/reader/mark.svg','image/svg+xml'], ['/reader/touch.png','image/png'],
]);

createServer(async (req,res)=>{
  const url = URL.parse(req.url,'http://localhost');
  if (!url) return res.writeHead(400).end();
  const {pathname,searchParams} = url;
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-cache');
  if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end();
  if (pathname==='/' || pathname==='/reader') return res.writeHead(302,{Location:'/reader/'}).end();
  if (files.has(pathname)) {
    try {
      const data = pathname==='/reader/' ? (await readFile('reader/index.html','utf8'))
        .replace('<html ', '<html data-sync ')
        .replaceAll('href="../feed.', 'href="https://shujie-xu.github.io/ai-daily/feed.')
        : await readFile(pathname.slice(1));
      return res.writeHead(200,{'Content-Type':files.get(pathname)}).end(data);
    } catch { return res.writeHead(503).end(); }
  }
  const channel = channels.find(c=>pathname==='/'+c.key+'.json');
  if (channel) {
    const feed = feeds.get(channel.key);
    if (!feed) return res.writeHead(503).end();
    const modified = new Date(feed._synced).toUTCString();
    res.setHeader('Last-Modified',modified);
    if (req.headers['if-modified-since']===modified) return res.writeHead(304).end();
    return res.writeHead(200,{'Content-Type':'application/feed+json; charset=utf-8'}).end(JSON.stringify(feed,(k,v)=>k==='_images' ? undefined : v));
  }
  const src = searchParams.get('url');
  if (pathname!=='/image' || !allowed.has(src)) return res.writeHead(404).end();
  try {
    const data = await cached(src);
    const split = data.indexOf(10);
    res.writeHead(200,{'Content-Type':data.toString('ascii',0,split),'Cache-Control':'private, max-age=86400'}).end(data.subarray(split+1));
  } catch { res.writeHead(302,{Location:src}).end(); }
}).listen(8791,'127.0.0.1');

let running = false;
function tick() {
  setTimeout(tick, syncInterval - Date.now()%syncInterval);
  if (running) return;
  running = true;
  sync().catch(console.error).finally(()=>running=false);
}
tick();
