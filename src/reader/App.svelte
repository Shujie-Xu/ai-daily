<script>
  import { onMount, tick } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import { syncInterval } from '../channels.mjs';
  import { latest, layout, normalize, edition } from '../core.mjs';
  import { brand, daily, publications, archive as dailyArchive, synced, get, save, stamp, format, readFeed, errorMessage, exportList, photo, originalImage } from './library.js';
  import Icon from './Icon.svelte';
  import Reader from './Reader.svelte';
  import Manage from './Manage.svelte';
  import Publication from './Publication.svelte';

  const tabs = ['首页','书架','收藏'];
  const feeds = new SvelteMap();
  const stored = get('sources', null);
  const defaults = !stored || (stored.length===1 && stored[0].url===daily && stored[0].name==='AI Daily');
  let sources = $state.raw(defaults ? [...publications, dailyArchive] : stored);
  let saved = $state.raw(get('saved', []));
  let dark = $state(get('dark', matchMedia('(prefers-color-scheme:dark)').matches));
  let compact = $state(get('compact', false));
  let small = $state(false);
  let menu, search = $state(), notice = $state(''), timer;
  let manage = $state.raw(null), reader = $state.raw(null);
  let loading = $state(true), archive = $state.raw([]), past = $state.raw(null);
  const date = new URL(location.href).searchParams.get('date');
  const initialRoute = (/^\d{4}-\d\d-\d\d$/.test(date) ? {tab:'订阅',url:daily,date} : history.state?.tab ? history.state : {tab:'首页'});
  let route = $state.raw({tab:initialRoute.tab,url:initialRoute.url,date:initialRoute.date,query:initialRoute.query});
  let tab = $derived(route.tab);
  let active = $derived(tabs.indexOf(tab==='订阅'?'书架':tab));
  let selected = $derived(sources.find(s => s.url === route.url) || (route.url === daily && {name:'AI Daily',url:daily}));
  let query = $state(history.state?.query || '');
  let shelf = $derived(sources.map(s => {
    const feed = feeds.get(s.url);
    const plan = latest(feed?.items || []);
    return {...s, plan, first:plan.sections[0]?.items[0], error:feed?.error, synced:feed?.synced};
  }));
  let results = $derived(tab === '搜索' && query.trim()
    ? layout(sources.flatMap(s => feeds.get(s.url)?.items || []), {query:query.trim()}) : null);
  let issue = $derived.by(() => {
    if (!selected) return;
    const items = feeds.get(selected.url)?.items || [];
    if (!items.some(a => a.date)) return {plan:layout(items), dates:[]};
    const extra = items.filter(a => !a.date);
    const dailyIssue = selected.url === daily;
    const plan = layout(dailyIssue && past && past.date === route.date ? past.items : items,{mode:'edition', date:route.date});
    const dates = dailyIssue && archive.length ? archive : plan.issues;
    if (extra.length) return {plan:route.date === 'other' ? {...layout(extra),date:'other'} : plan, dates:[...dates,'other']};
    return {plan,dates};
  });
  $effect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; });

  function toast(text) {
    notice = text;
    clearTimeout(timer);
    timer = setTimeout(() => notice = '', 2000);
  }
  function bookmark(a) {
    const remove = saved.some(item => item.id === a.id);
    const next = remove ? saved.filter(item => item.id !== a.id) : [a,...saved];
    if (save('saved',next)) saved = next;
  }
  const marks = $derived(new Set(saved.map(a=>a.id)));
  function open(items, i, quick = false) {
    reader = {items,i,quick};
    history.pushState({...route,reading:items[i].id,quick},'');
  }
  function move(a,quick) {
    history.replaceState({...route,reading:a.id,quick},'');
  }
  function restore() {
    if (!history.state?.reading || reader || loading) return;
    const plans = tab === '首页' ? shelf.map(s=>s.plan) : [issue?.plan || results || layout(saved,{mode:'saved'})];
    for (const plan of plans) {
      const items = plan.sections.flatMap(s=>s.items);
      const i = items.findIndex(a => a.id === history.state.reading);
      if (i >= 0) { reader = {items,i,quick:history.state.quick}; return; }
    }
  }
  function go(tab,url) {
    if (tab === route.tab && url === route.url) {
      scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
      return;
    }
    if (menu.matches(':popover-open')) menu.hidePopover();
    route = {tab,url};
    query = '';
    history.pushState(route,'',location.pathname);
    scrollTo(0,0);
    if (tab === '搜索') tick().then(()=>search?.focus());
    if (url === daily) loadIssue();
  }
  async function loadIssue() {
    const {date} = route;
    if (!archive.length) {
      fetch(new URL('data/manifest.json',daily),{cache:'no-cache'})
        .then(r=>r.json()).then(rows => archive = rows.filter(e=>e.total && /^\d{4}-\d\d-\d\d$/.test(e.date)).map(e=>e.date)).catch(()=>{});
    }
    if (!date || date === past?.date || feeds.get(daily)?.items?.some(a=>a.date === date)) return;
    try {
      const res = await fetch(new URL('data/'+date+'.json',daily));
      if (!res.ok) throw Error();
      const items = edition(await res.json(),new URL('.',daily).href);
      if (route.date === date) past = {date, ...normalize({title:'AI Daily',items},daily)};
    } catch { if (route.date === date) toast('该期暂时无法打开'); }
  }
  async function changeIssue(date) {
    route = {...route,date};
    history.replaceState(route,'',route.url === daily ? '?date='+date : location.pathname);
    if (route.url === daily) await loadIssue();
    if (route.date === date) scrollTo(0,0);
  }
  let lastRefresh = 0;
  async function refresh(mode='manual') {
    lastRefresh = Date.now();
    loading = true;
    let list = sources;
    if (mode==='auto') list = sources.filter(s=>publications.some(p=>p.url===s.url));
    else if (route.url===daily && !sources.some(s=>s.url===daily)) list = [...sources,dailyArchive];
    await Promise.all(list.map(async s => {
      try { feeds.set(s.url,s.local || await readFeed(s.url)); }
      catch (e) { feeds.set(s.url,{...feeds.get(s.url),error:errorMessage(e)}); }
    }));
    if (route.url === daily && mode!=='auto') await loadIssue();
    loading = false;
    if (mode==='initial') restore();
    if (mode==='manual') toast(shelf.some(s=>s.error) ? '部分订阅未更新' : '已更新订阅');
  }
  function store(next) {
    if (!save('sources',next)) return;
    sources = next;
    manage = null;
    go('书架');
    if (next.some(s=>!feeds.has(s.url))) refresh();
  }
  function setQuery(value) {
    query = value;
    route = {...route,query};
    history.replaceState(route,'');
  }
  async function pop() {
    const state = history.state || {tab:'首页'};
    if (!state.reading) reader = null;
    if (state.tab !== tab || state.url !== route.url || state.date !== route.date) {
      route = {tab:state.tab,url:state.url,date:state.date,query:state.query};
      query = state.query || '';
      if (route.url === daily) await loadIssue();
    }
    restore();
  }
  function key(e) {
    if (reader || manage || menu.matches(':popover-open')) return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      if (tab === '搜索') search.focus(); else go('搜索');
    } else if (tab === '搜索' && e.key === 'Escape') go('首页');
  }
  onMount(()=>{
    if (!history.state?.reading) history.replaceState(route,'');
    refresh('initial');
    if (!synced) return;
    function check() {
      const afterSync = Math.floor((Date.now()-45000)/syncInterval)*syncInterval + 45000;
      if (!document.hidden && !loading && lastRefresh<afterSync) refresh('auto');
    }
    const interval = setInterval(check, 30000);
    document.addEventListener('visibilitychange',check);
    return ()=>{
      clearInterval(interval);
      document.removeEventListener('visibilitychange',check);
    };
  });
</script>

<svelte:window onpopstate={pop} onkeydown={key} onscroll={()=>small=scrollY>96}/>
<header>
  <a href="./" class="brand" onclick={e=>{e.preventDefault();go('首页')}}><img src={document.querySelector('link[rel=icon]').href} alt=""/>{brand}</a>
  <button class="more" aria-label="更多" title="更多" popovertarget="menu"><Icon name="more"/></button>
  <div id="menu" popover="auto" bind:this={menu} onclickcapture={()=>menu.hidePopover()} role="group">
    <button onclick={()=>manage={kind:'添加订阅'}}><Icon name="add"/>添加订阅</button>
    <button onclick={()=>refresh()} disabled={loading}><Icon name="refresh"/>刷新订阅</button>
    <button onclick={()=>{compact=!compact;save('compact',compact)}}><Icon name={compact?'expand':'list'}/>{compact?'显示摘要':'仅看标题'}</button>
    <button onclick={()=>{dark=!dark;save('dark',dark)}}><Icon name={dark?'sun':'theme'}/>{dark?'浅色模式':'深色模式'}</button>
  </div>
</header>
<nav aria-label="阅读" class:small>
  <button class="find" aria-label="搜索" title="搜索" aria-pressed={tab==='搜索'} onclick={()=>go('搜索')}>
    <Icon name="search"/><span>搜索</span>
  </button>
  <div class="tabs" class:inactive={active<0} style:--at={active}>
    {#each tabs as t,i}
      <button aria-label={t} aria-pressed={active===i} onclick={()=>go(t)}><Icon name={t}/><span>{t}</span></button>
    {/each}
  </div>
  <div class="following">
    <h2>我的订阅</h2>
    {#each sources as s (s.url)}
      <button aria-pressed={route.url===s.url} onclick={()=>go('订阅',s.url)}><Icon name="channel"/><span>{s.name}</span></button>
    {/each}
    <button class="add-source" onclick={()=>manage={kind:'添加订阅'}}><Icon name="add"/>添加订阅</button>
  </div>
</nav>

{#snippet pub(plan,source=null)}
  <Publication query={tab==='搜索'?query.trim():''} {plan} {source} {open} {bookmark} {marks} {compact} enter={url=>go('订阅',url)}
    dates={tab==='订阅'?issue.dates:[]} {changeIssue} rss={()=>manage={kind:'订阅 AI Daily'}}/>
{/snippet}
<main class:wide={(tab==='首页'||tab==='订阅')&&!compact}>
  {#if tab!=='书架' && shelf.some(s=>s.error && (!selected || s.url===selected.url))}
    <button class="warn" onclick={()=>go('书架')}>部分订阅未更新，前往书架查看 ↗</button>
  {/if}
  {#key route.tab + (route.url||'')}
    <div class="page">
      {#if tab==='首页'}
        {#each shelf.filter(s=>s.first && s.url!==daily) as s (s.url)}
          {@render pub(s.plan,s)}
        {:else}
          {#if loading}<p class="empty">正在加载订阅…</p>
          {:else}<button class="primary center" onclick={()=>manage={kind:'添加订阅'}}>添加订阅</button>{/if}
        {/each}
      {:else if tab==='书架'}
        <div class="line shelf-title"><h1>书架</h1>
          <button aria-label="导出 OPML" onclick={()=>exportList(sources)}><Icon name="export"/></button>
        </div>
        <div class="shelf">
          {#each shelf as s,i (s.url)}
            {@const image=s.first && photo(s.first)}
            <div class="source">
              <button class="source-link" onclick={()=>go('订阅',s.url)}>
                {#if image}<img alt="" src={image} onerror={e=>{if (!originalImage(e.target)) e.target.hidden=true}}/>{/if}
                <span><strong>{s.name}</strong><small>{#if s.synced}{new Date(s.synced).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})} 同步 · {/if}{s.first?.title || (s.local?'本地文件':new URL(s.url).host)}</small></span>
                {#if stamp(s.first)}<small>{format(stamp(s.first),{month:'long',day:'numeric'})}</small>{/if}
              </button>
              <button aria-label="管理订阅" onclick={()=>manage={kind:'管理订阅',i}}><Icon name="more"/></button>
              {#if s.error}<p class="warn">{s.error}</p>
              {:else if s.synced && Date.now()-s.synced>2*syncInterval+60000}<p class="warn">同步延迟 · {new Date(s.synced).toLocaleString('zh-CN')}</p>{/if}
            </div>
          {/each}
        </div>
        <button class="new" onclick={()=>manage={kind:'添加订阅'}}><Icon name="add"/>添加订阅</button>
      {:else if tab==='收藏'}
        <h1>收藏</h1>
        {#if saved.length}{@render pub(layout(saved,{mode:'saved'}))}
        {:else}<div class="empty"><Icon name="收藏"/><h2>暂无收藏</h2><p>轻点文章旁的书签，稍后在这里阅读。</p></div>{/if}
      {:else if tab==='搜索'}
        <div class="search"><Icon name="search"/><input type="search" aria-label="搜索文章" placeholder="搜索标题和正文" bind:this={search} bind:value={query}
          oninput={e=>setQuery(e.currentTarget.value)}/>
          <button onclick={()=>go('首页')}>取消</button>
        </div>
        {#if results}
          {#if results.sections.length}{@render pub(results)}
          {:else}<p class="empty">没有找到与「{query}」匹配的报道</p>{/if}
        {:else}
          <h2>按主题浏览</h2>
          <div class="topics">
            {#each [...new Set(shelf.flatMap(s=>(feeds.get(s.url)?.items||[]).map(a=>a.category)).filter(Boolean))].slice(0,12) as topic}
              <button onclick={()=>setQuery(topic)}>{topic}</button>
            {/each}
          </div>
        {/if}
      {:else if selected}
        {#if issue.plan.sections.length}{@render pub(issue.plan, selected)}
        {:else}<p class="empty">{loading?'正在加载订阅…':'暂无内容'}</p>{/if}
      {/if}
    </div>
  {/key}
</main>
{#if reader}
  <Reader {...reader} {bookmark} {marks} {move} close={()=>history.back()} />
{:else if manage}
  <Manage {...manage} {sources} {store} {feeds} close={()=>manage=null}/>
{/if}
{#if notice}<div id="toast" role="status">{notice}</div>{/if}
