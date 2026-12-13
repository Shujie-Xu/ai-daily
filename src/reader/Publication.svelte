<script>
  import { SvelteSet } from 'svelte/reactivity';
  import { daily, host, stamp, format, language, headline, photo, summary, originalImage } from './library.js';
  import Icon from './Icon.svelte';

  let {plan,source,query,dates,enter,changeIssue,rss,open,marks,bookmark,compact} = $props();
  const missing = new SvelteSet();
  const all = $derived(plan.sections.flatMap(s=>s.items));
  const first = $derived(all[0]);
  const lead = $derived(source && !compact && first);
  const index = $derived(dates.indexOf(plan.date));
  const issue = $derived(dates.length > 0);
  const sections = $derived(plan.sections.map(s=>({...s, items:lead && s.items[0]===lead ? s.items.slice(1) : s.items})).filter(s=>s.items.length));
  function excerpt(a) {
    if (query) {
      const text = a.body.replace(/\*\*/g,' ');
      const at = text.toLowerCase().indexOf(query.toLowerCase());
      if (at>=0) return (at>24?'…':'')+text.slice(Math.max(0,at-24),at+160);
    }
    return a.subhead || summary(a);
  }
  const dateLabel = d => d === 'other' ? '未分期文章' : format(d+'T12:00:00',{year:'numeric',month:'long',day:'numeric'});
</script>

{#snippet story(a,cover=false)}
  {@const image = !compact && photo(a)}
  {@const publisher = source ? host(a.url) : a.publisher}
  {@const title = !compact && a.headline || a.title}
  {@const dek = excerpt(a)}
  {@const marked = marks.has(a.id)}
  <article lang={language(title)} class:lead={cover} class:plain={!image || missing.has(image)}>
    <button class="story" onclick={()=>open(all,all.indexOf(a))}>
      {#if image && !missing.has(image)}
        <span class="frame"><img src={image} loading={cover?'eager':'lazy'} alt="" decoding="async" onerror={e=>{if (!originalImage(e.target)) missing.add(image)}}/></span>
      {/if}
      <span class="copy">
        {#if a.category}<span class="category">{a.category}</span>{/if}
        <strong>{@html headline(title)}</strong>
        {#if !compact && (cover || !plan.leadId || a.subhead) && dek && dek!==title}
          {#if cover && a.subhead && summary(a) && summary(a)!==a.title}
            <span class="dek full">{summary(a).slice(0,300)}</span>
          {/if}
          {@const offset = query?dek.toLowerCase().indexOf(query.toLowerCase()):-1}
          <span class="dek">
            {#if offset>=0}{dek.slice(0,offset)}<mark>{dek.slice(offset,offset+query.length)}</mark>{dek.slice(offset+query.length)}
            {:else}{dek.slice(0,300)}{/if}
          </span>
        {/if}
        <span class="byline">{publisher}</span>
      </span>
    </button>
    <button class="mark" aria-label={marked?'取消收藏':'收藏'} aria-pressed={marked} onclick={()=>bookmark(a)}><Icon name="收藏"/></button>
  </article>
{/snippet}

<div class="publication" class:spread={lead && sections.length}>
  {#if source}
    <div class="mast">
      <h1>
        {#if source.plan}<button onclick={()=>enter(source.url)}>{source.name}<Icon name="next"/></button>
        {:else}{source.name}{/if}
      </h1>
      {#if issue}
        <div class="issuebar">
          <button aria-label="上一期" disabled={index<0||index>=dates.length-1} onclick={()=>changeIssue(dates[index+1])}><Icon name="prev"/></button>
          <label>{dateLabel(plan.date)} <Icon name="down"/>
            <select aria-label="选择期次" value={plan.date} onchange={e=>changeIssue(e.currentTarget.value)}>
              {#each dates as d}<option value={d}>{d}</option>{/each}
            </select>
          </label>
          <button aria-label="下一期" disabled={index<=0} onclick={()=>changeIssue(dates[index-1])}><Icon name="next"/></button>
          {#if source.url===daily}<button aria-label="订阅 AI Daily" onclick={rss}><Icon name="rss"/></button>{/if}
        </div>
      {:else if stamp(first)}
        <small>{format(stamp(first),{month:'long',day:'numeric'})} {format(stamp(first),{weekday:'short'})}{#if !first.date} · {new Date(first.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}{/if}</small>
      {/if}
      <button class="quick" onclick={()=>open(all,0,true)}><Icon name="quick"/>速览</button>
    </div>
  {/if}
  {#if lead}{@render story(lead,true)}{/if}
  {#if sections.length}
    <div class="contents" class:headlines={compact}>
      {#each sections as section}
        <section>
          {#if section.key}<h2 class:date={!plan.leadId}>{plan.leadId?section.key:dateLabel(section.key)}</h2>{/if}
          {#each section.items as a}{@render story(a)}{/each}
        </section>
      {/each}
    </div>
  {/if}
</div>
