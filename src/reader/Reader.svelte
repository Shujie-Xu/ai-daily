<script>
  import { onMount, tick, untrack } from 'svelte';
  import { article } from '../core.mjs';
  import { get, save, host, photo, summary, headline, stamp, format, language, originalImage } from './library.js';
  import Icon from './Icon.svelte';
  let {items, i, quick, close, marks, bookmark, move} = $props();
  let index = $state(untrack(()=>i)), brief = $state(untrack(()=>quick)), settings = $state(false);
  let panel, page = $state(), viewport, gallery, drag, lastTop = 0, settling = false, closing = false, notice = $state(''), timer;
  let image = $state(''), zoom = $state(false), progress = $state(0), edge = $state(0);
  let size = $state(get('size',1)), serif = $state(get('serif',false));
  const sizes = [16,18,20,23];
  let current = $derived(items[index]);
  let marked = $derived(marks.has(current.id));
  const positions = get('positions',[]);
  const motion = !matchMedia('(prefers-reduced-motion:reduce)').matches;
  const easing = 'cubic-bezier(.2,.8,.18,1)';
  function remember() {
    if (brief) return;
    const found = positions.findIndex(p=>p.id===current.id);
    if (found>=0) positions.splice(found,1);
    if (lastTop>64) positions.unshift({id:current.id,top:lastTop});
    save('positions',positions.slice(0,50));
  }
  function measure() {
    if (!page?.isConnected) return;
    lastTop = page.scrollTop;
    const height = page.scrollHeight-page.clientHeight;
    progress = height>0 ? page.scrollTop/height : 0;
  }
  async function position() {
    await tick();
    if (!page) return;
    const top = !brief && positions.find(p=>p.id===current.id)?.top;
    page.scrollTop = top||0;
    measure();
    const target = page;
    if (top) {
      for (const img of page.querySelectorAll('img')) {
        if (!img.complete) img.onload=()=>{if(page===target && page.scrollTop<top) page.scrollTop=top};
      }
    }
  }
  onMount(()=>{
    panel.showModal();
    panel.focus({preventScroll:true});
    position();
    syncGallery();
    return ()=>{remember();clearTimeout(timer);panel.close()};
  });
  async function turn(next, swiped = false) {
    if (settling || !items[next] || next===index) return;
    remember();
    const direction = Math.sign(next-index);
    index = next;
    settings = false;
    move(current,brief);
    await position();
    if (page && motion && !swiped) page.animate([
      {transform:'translateX('+direction*62+'px)',opacity:0},
      {transform:'none',opacity:1}
    ],{duration:320,easing});
  }
  async function toggle() {
    if (settling) return;
    remember();
    brief = !brief; settings = false;
    move(current,brief);
    await position();
    if (page && motion) page.animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],{duration:300,easing});
  }
  function exit() {
    if (closing) return;
    closing = true;
    if (!motion) return close();
    panel.animate([{transform:panel.style.transform || 'none',opacity:1},{transform:'translateY(12vh) scale(.97)',opacity:0}],
      {duration:165,easing:'ease-in',fill:'forwards'}).onfinish = close;
  }
  function start(e) {
    if (settling || !e.isPrimary || e.button || e.target.closest('button:not(.photo), a, input, audio, video') || e.clientX<18) return;
    drag = {down:e.currentTarget!==viewport,id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,dx:0};
  }
  function track(e) {
    if (drag?.id!==e.pointerId) return;
    const x = e.clientX-drag.x, y = e.clientY-drag.y;
    if (drag.down) {
      if (y<0 && !drag.dx) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.dx=Math.max(0,y);
      panel.style.transform='translateY('+drag.dx+'px)';
      return;
    }
    if (!drag.dx) {
      if (Math.max(Math.abs(x),Math.abs(y))<9) return;
      if (Math.abs(y)>Math.abs(x) || window.getSelection()?.type==='Range') {drag=null;return;}
      viewport.setPointerCapture(e.pointerId);
    }
    edge = items[index-Math.sign(x)] ? -Math.sign(x) : 0;
    drag.dx = edge ? x : x*.16;
    viewport.style.setProperty('--dx',drag.dx+'px');
  }
  async function release(e) {
    if (drag?.id!==e.pointerId) return;
    const {dx,t,down}=drag;
    drag = null;
    if (down) {
      if (e.type==='pointerup' && dx>72) return exit();
      panel.style.transform='';
      if (motion) panel.animate([{transform:'translateY('+dx+'px)'},{transform:'none'}],{duration:270,easing});
      return;
    }
    if (!dx) return;
    const next = index+edge;
    const advance = e.type==='pointerup' && edge && (Math.abs(dx)>viewport.clientWidth*.22 ||
      (Math.abs(dx)>34 && Math.abs(dx)/(e.timeStamp-t)>.42));
    if (motion) {
      settling = true;
      const animations = [...viewport.children].map(sheet=>sheet.animate([
        {transform:'translateX('+dx+'px)'},
        {transform:'translateX('+(advance?-edge*100:0)+'%)'}
      ],{duration:240,easing}));
      await Promise.allSettled(animations.map(a=>a.finished));
      settling = false;
    }
    if (!viewport?.isConnected) return;
    edge = 0;
    viewport.style.removeProperty('--dx');
    if (advance) turn(next,true);
  }
  function keys(e) {
    if (image || e.target.matches('audio,video,input')) return;
    if (e.key==='ArrowLeft') turn(index-1);
    if (e.key==='ArrowRight') turn(index+1);
  }
  function dismiss(e) {
    e.preventDefault();
    if (settings) settings=false;
    else exit();
  }
  async function typeset(n,font) {
    const anchor = [...page.querySelectorAll('.body p')].find(p=>p.offsetTop+p.offsetHeight>page.scrollTop);
    const offset = anchor && (page.scrollTop-anchor.offsetTop)/anchor.offsetHeight;
    size=n; serif=font;
    save('size',size);save('serif',serif);
    await tick();
    if (offset>=0 && anchor?.isConnected) page.scrollTop=anchor.offsetTop+offset*anchor.offsetHeight;
    measure();
  }
  async function magnify(e) {
    const {clientX:x,clientY:y} = e;
    zoom = !zoom;
    await tick();
    gallery.scrollTo(zoom ? x*1.2 : 0,zoom ? y*1.2 : 0);
  }
  function enlarge(url) {
    history.pushState({...history.state,photo:url},'');
    syncGallery();
  }
  function syncGallery() {
    image = history.state?.photo || '';
    zoom = false;
    if (image && !gallery.open) gallery.showModal();
    if (!image && gallery.open) gallery.close();
  }
  async function share() {
    const data = {title:current.title,url:current.url};
    if (navigator.share) {
      try { await navigator.share(data);return; }
      catch(e) { if (e.name==='AbortError') return; }
    }
    try { await navigator.clipboard.writeText(data.url);notice='已复制原文链接'; }
    catch { notice='请在原文链接上长按复制'; }
    clearTimeout(timer);
    timer=setTimeout(()=>notice='',2000);
  }
</script>
<svelte:window onpopstate={syncGallery} onkeydown={keys} onpagehide={remember}/>
{#snippet picture(url,alt='')}
  <button class="photo" aria-label="查看原图" onclick={e=>enlarge(e.currentTarget.querySelector('img').src)}>
    <img draggable="false" src={url} alt={alt||''}
      onload={e=>e.currentTarget.closest('.digest')?.style.setProperty('--art','url('+JSON.stringify(e.currentTarget.currentSrc)+')')}
      onerror={e=>{if (!originalImage(e.target)) e.target.parentElement.hidden=true}}/>
  </button>
{/snippet}

{#snippet content(a)}
  {@const split=a.headline && a.subhead && a.title===a.headline+'：'+a.subhead}
  {@const pic=photo(a)}
  <div class="reading" lang={language(a.title+a.body.slice(0,90))} class:digest={brief}>
    {#if brief && pic}{@render picture(pic)}{/if}
    <div class="meta">{a.publisher}{#if a.category}<span>{a.category}</span>{/if}
      {#if stamp(a)}<span>{format(stamp(a),{month:'long',day:'numeric'})}</span>{/if}
    </div>
    <h1>{@html headline(split?a.headline:a.title)}</h1>
    {#if brief}
      {#if summary(a) && summary(a)!==a.title}<p class="abstract">{summary(a).slice(0,260)}{summary(a).length>260?'…':''}</p>{/if}
      <button class="read" onclick={toggle}>阅读全文 <Icon name="arrow"/></button>
    {:else}
      {#if split}<p class="subhead">{a.subhead}</p>{/if}
      <div class="body" class:serif style:font-size={sizes[size]+'px'}>
        {#each article(a).blocks as block}
          {#if block.type==='paragraph'}
            <p>{#if a.date}{#each block.text.split('**') as part,j}{#if j%2}<b>{part}</b>{:else}{part}{/if}{/each}{:else}{block.text}{/if}</p>
          {:else if block.type==='image'}{@render picture(block.url,block.alt)}
          {:else if block.type==='context'}<blockquote><h3>背景</h3>{block.text}</blockquote>
          {:else if block.type==='source'}<a href={block.url} target="_blank" rel="noopener noreferrer">阅读原文 · {host(block.url)}<Icon name="external"/></a>
          {:else if block.type==='audio'}<audio controls preload="none" src={block.url}></audio>
          {:else if block.type==='video'}<video controls playsinline preload="none" src={block.url} muted></video>{/if}
        {/each}
      </div>
      {#if items[index+1]}<button class="read-next" onclick={()=>turn(index+1)}><span><small>下一篇</small><strong>{@html headline(items[index+1].title)}</strong></span><Icon name="next"/></button>{/if}
    {/if}
  </div>
{/snippet}

<dialog class="detail" bind:this={panel} aria-label="阅读" oncancel={dismiss} onclick={e=>{if(e.target===panel)exit()}}>
  <div class="toolbar" role="group" onpointerdown={start} onpointermove={track} onpointerup={release} onpointercancel={release}>
    <div class="line">
      <button aria-label="关闭" onclick={exit}><Icon name="close"/></button>
      <div class="switch" class:second={!brief}>
        <button aria-pressed={brief} onclick={()=>!brief&&toggle()}>速览</button>
        <button aria-pressed={!brief} onclick={()=>brief&&toggle()}>正文</button>
      </div>
      <div class="tools">
        {#if !brief}<button aria-label="阅读排版" aria-expanded={settings} onclick={()=>settings=!settings}><Icon name="type"/></button>{/if}
        {#if current.url}<button aria-label="分享原文" onclick={share}><Icon name="share"/></button>{/if}
        <button class="mark" aria-label={marked?'取消收藏':'收藏'} aria-pressed={marked} onclick={()=>bookmark(current)}><Icon name="收藏"/></button>
      </div>
    </div>
    {#if settings}
      <div id="typeset">
        <div role="group" aria-label="正文字号">{#each sizes as n,j}<button style:font-size={n+'px'} aria-label={n+' 像素'} aria-pressed={j===size} onclick={()=>typeset(j,serif)}>A</button>{/each}</div>
        <div role="group" aria-label="正文字体"><button aria-pressed={!serif} onclick={()=>typeset(size,false)}>黑体</button><button class="serif" aria-pressed={serif} onclick={()=>typeset(size,true)}>宋体</button></div>
      </div>
    {/if}
    {#if !brief}<div class="progress" style:transform={'scaleX('+progress+')'}></div>{/if}
  </div>
  <div class="viewport" bind:this={viewport} role="group" onpointerdown={start} onpointermove={track} onpointerup={release} onpointercancel={release}>
    {#key current.id+brief}
      <div class="sheet" bind:this={page} onscroll={measure}>
        {@render content(current)}
      </div>
    {/key}
    {#if edge}<div class="sheet incoming" inert style:left={edge*100+'%'}>{@render content(items[index+edge])}</div>{/if}
  </div>
  <div class="pager">
    <button aria-label="上一篇" disabled={!index} onclick={()=>turn(index-1)}><Icon name="prev"/></button>
    {#if brief && items.length>1 && items.length<=7}
      <div class="dots">
        {#each items as a,j}
          <button aria-label={a.title} aria-current={index===j} onclick={()=>turn(j)}></button>
        {/each}
      </div>
    {:else}
      <span aria-live="polite">{index+1} <small>/ {items.length}</small></span>
      {#if items.length>1}<input type="range" min="1" max={items.length} value={index+1} aria-label="跳到文章" style:--fill={index/(items.length-1)*100+'%'} oninput={e=>turn(+e.currentTarget.value-1)}/>{/if}
    {/if}
    <button aria-label="下一篇" disabled={!items[index+1]} onclick={()=>turn(index+1)}><Icon name="next"/></button>
  </div>
  {#if notice}<div id="toast" role="status">{notice}</div>{/if}
</dialog>
<dialog bind:this={gallery} class="gallery" aria-label="原图" oncancel={e=>{e.preventDefault();history.back()}}>
  {#if image}
    <button aria-label="关闭原图" onclick={()=>history.back()}><Icon name="close"/></button>
    <button class="zoom" class:zoomed={zoom} aria-label={zoom?'缩小':'放大'} onclick={magnify}><img alt="报道原图" src={image}/></button>
  {/if}
</dialog>
