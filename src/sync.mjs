import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { normalize, parseSubscription } from './core.mjs';
import { readHTML } from './formats.mjs';
import { channels, publicImage, snapshot } from './channels.mjs';

const dir = 'docs/channels';
const site = 'https://shujie-xu.github.io/ai-daily/channels/';
const git = (...args) => execFileSync('git',args,{encoding:'utf8',timeout:180000}).trim();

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

// Only images with temporary access codes need a copy on Pages.
const media = new Map();
async function preserve(src, referer) {
  if (!src.startsWith('https://mp.toutiao.com/mp/agw/article_material/open_image/get?')) return publicImage(src);
  const key = createHash('sha256').update(src).digest('hex');
  if (!media.has(key)) {
    const response = await download(src,referer);
    const ext = response.headers.get('content-type')?.match(/^image\/(png|jpeg|gif|webp|avif)\b/i)?.[1];
    if (!ext) return '';
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      if ((size+=chunk.length)>12*1024*1024) throw Error('Image too large');
      chunks.push(chunk);
    }
    if (!size) return '';
    const file = key+'.'+ext.toLowerCase();
    await replace(dir+'/'+file,Buffer.concat(chunks));
    media.set(key,file);
  }
  return site+media.get(key);
}

async function update(channel) {
  const path = dir+'/'+channel.key+'.json';
  const previous = await readFile(path,'utf8').catch(e=>{
    if (e.code!=='ENOENT') throw e;
    return '';
  });
  const items = await articles(channel);
  let missing = 0;
  for (const item of items) {
    for (const m of item.media) {
      if (m.type!=='image') continue;
      const src = m.url;
      const image = await preserve(src,item.url).catch(()=> '');
      if (item.image===src) item.image = image;
      if (!image) missing++;
      m.url = image;
    }
    item.media = item.media.filter(m=>m.url);
    item.image ||= item.media.find(m=>m.type==='image')?.url || '';
  }
  const feed = snapshot(channel.name, items, previous ? JSON.parse(previous).items : []);
  const data = JSON.stringify(feed);
  if (previous!==data) await replace(path,data);
  console.log(channel.name,feed.items.length,'articles,',missing,'unavailable images',previous===data?'unchanged':'updated');
}

git('pull','--rebase','--autostash','origin','gh-pages');
await mkdir(dir,{recursive:true});
for (const file of await readdir(dir)) {
  const match = file.match(/^([a-f0-9]{64})\.(png|jpeg|gif|webp|avif)$/);
  if (match) media.set(match[1],file);
}
await Promise.all(channels.map(channel=>update(channel).catch(e=>{
  console.error(channel.name,e.message);
  process.exitCode = 1;
})));

const feeds = await Promise.all(channels.map(c=>readFile(dir+'/'+c.key+'.json','utf8')));
const publish = channels.map(c=>dir+'/'+c.key+'.json');
for (const file of media.values()) {
  if (feeds.some(text=>text.includes(site+file))) publish.push(dir+'/'+file);
  else await unlink(dir+'/'+file);
}
git('add','--update','--',dir);
git('add','--',...publish);
if (git('diff','--cached','--name-only','--',dir)) {
  git('commit','--only','-m','Update Verso publications','--',dir);
}
if (git('rev-parse','HEAD')!==git('rev-parse','origin/gh-pages')) {
  git('push','origin','HEAD:gh-pages');
  console.log('Published',git('rev-parse','--short','HEAD'));
}
