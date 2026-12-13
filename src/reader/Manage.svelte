<script>
  import { onMount } from 'svelte';
  import { daily, publications, archive, feedURL, subscriptions, http, errorMessage, readFeed } from './library.js';
  import Icon from './Icon.svelte';
  let {kind,i,sources,store,feeds,close} = $props();
  const source = $derived(sources[i]);
  let panel, name = $state(''), order = $state(0), url = $state('');
  let imports = $state.raw([]), warning = $state(''), busy = $state(false), removing = $state(false);
  onMount(()=>{
    name = source?.name || '';
    order = i || 0;
    panel.showModal();
    return ()=>panel.close();
  });
  async function add(file, address) {
    if (busy) return;
    warning = '';
    busy = true;
    try {
      address = feedURL(address);
      if (!address) throw Error('请输入有效的订阅地址');
      if (sources.some(s=>s.url===address)) throw Error('该来源已在书架中');
      const feed = await readFeed(address,file);
      if (!panel?.open) return;
      if (feed.format==='opml') {
        imports = subscriptions(feed.sources).filter(f=>!sources.some(s=>s.url===f.url));
        if (!imports.length) throw Error('没有可添加的新订阅');
      } else {
        feeds.set(address,feed);
        store([...sources,{url:address,name:feed.title,local:file?feed:undefined}]);
      }
    } catch (e) { warning = errorMessage(e); }
    finally { busy = false; }
  }
  function edit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    const next = sources.filter(s=>s!==source);
    next.splice(order,0,{...source,name:name.trim()});
    store(next);
  }
  async function copy(e) {
    const field = e.currentTarget;
    field.select();
    try { await navigator.clipboard.writeText(field.value); warning='已复制地址'; }
    catch { warning='已选中，请手动复制'; }
  }
</script>

<dialog bind:this={panel} aria-label={kind} oncancel={close} closedby="any" onclose={close}>
  <div class="line"><h2>{kind}</h2><button aria-label="关闭" onclick={close}><Icon name="close"/></button></div>
  {#if source}
    {#if removing}
      <p>从书架移除「{source.name}」？已收藏的文章会保留。</p>
      <div class="line"><button onclick={()=>removing=false}>取消</button><button class="warn" onclick={()=>store(sources.filter(s=>s!==source))}>确认移除</button></div>
    {:else}
      <form onsubmit={edit}>
        <label>显示名称<input bind:value={name} required maxlength="60"/></label>
        <p class="note">{source.url}</p>
        {#if sources.length>1}
          <label>书架顺序<select bind:value={order}>
            {#each sources as _, j}<option value={j}>第 {j+1} 位</option>{/each}
          </select></label>
        {/if}
        <div class="line"><button type="button" class="warn" onclick={()=>removing=true}>移除订阅</button><button class="primary">保存</button></div>
      </form>
    {/if}
  {:else if kind==='订阅 AI Daily'}
    <p>RSS · 历史日报，含全文</p><input readonly aria-label="RSS" value={new URL('feed.xml',daily).href} onclick={copy}/>
    <p>JSON Feed · 每篇一条，含板块信息</p><input readonly aria-label="JSON Feed" value={daily} onclick={copy}/>
    <p class="note">{warning||'点按地址即可复制'}</p>
  {:else if imports.length}
    <p>确认从以下 {imports.length} 个地址读取内容？</p>
    <ol>{#each imports as s}<li>{s.url}</li>{/each}</ol>
    <button class="primary" onclick={()=>store([...sources,...imports])}>确认导入</button>
  {:else}
    <form onsubmit={e=>{e.preventDefault();add(null,http(url))}}>
      <label>订阅地址<input type="url" placeholder="https://…" required bind:value={url}/></label>
      <p class="note">支持可跨域访问的 RSS、Atom 和 JSON Feed。直接从源站读取。</p>
      <button class="primary" disabled={busy}>{busy?'正在读取…':'添加订阅'}</button>
    </form>
    <label class="upload">导入 XML、JSON 或 OPML 文件<input type="file" disabled={busy} accept=".rss,.atom,.xml,.json,.opml" onchange={e=>{
      const file=e.target.files[0]; if(file) add(file,'local:'+file.name);e.target.value='';
    }}/></label>
    {#each [...publications,archive] as entry}
      {#if !sources.some(s=>s.url===entry.url)}
        <button disabled={busy} onclick={()=>store([...sources,entry])}><Icon name="add"/>{entry.name}</button>
      {/if}
    {/each}
    {#if warning}<p class="warn" role="alert">{warning}</p>{/if}
  {/if}
</dialog>
