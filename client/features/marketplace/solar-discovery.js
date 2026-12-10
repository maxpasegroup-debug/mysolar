/* Public catalogue discovery only. No private/company endpoints, invented brands or listing claims. */
const SolarDiscovery = (() => {
  const categories = [
    {slug:'solar-panels',title:'Solar Panels',description:'Make electricity from sunlight.',search:'solar',art:'/assets/product-families/monocrystalline-solar-panel.webp'},
    {slug:'inverters',title:'Solar Inverters',description:'Make solar electricity usable.',search:'inverter',art:'/assets/product-families/hybrid-solar-inverter.webp'},
    {slug:'batteries',title:'Solar Batteries',description:'Store energy for later use.',search:'battery',art:'/assets/product-families/12-v-deep-cycle-agm-battery.webp'}
  ];
  const uuid = value => typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
  const e = value => escapeHTML(value??'');
  let panel,controller,version=0,loading=false,cached=null,paused=false;
  function artwork(c) {
    return `<img class="ds-fallback" src="${c.art}" alt="" loading="lazy" decoding="async"><small class="ds-image-note">Category illustration</small>`;
  }
  function markup() {
    const desktop=matchMedia('(min-width: 1000px)').matches;
    return `<div class="ds-panel" id="solar-discovery-guide" role="region" aria-labelledby="ds-guide-title">
      <div class="ds-top" data-lp-reveal>
        <img class="ds-landscape" src="/assets/discover-solar-landscape.webp" width="1320" height="880" alt="" loading="lazy" decoding="async">
        <div class="ds-intro">
          <p class="ds-eyebrow">DISCOVER SOLAR</p><h2 id="ds-guide-title">A brighter way to<br> <em>power your world.</em></h2>
          <p>Explore solar products, understand your options, and find the right starting point for your solar journey.</p>
          <span data-ds-link-slot>${link('/search','Explore All Solar Products '+icon('arrow'),'ds-marketplace')}</span>
        </div>
      </div>
      <div class="ds-overview lp-wrap">
        <div class="ds-about"><h3>About solar</h3><p>Solar panels turn sunlight into electricity. An inverter makes it usable in your home or business. Batteries can store energy for later.</p></div>
        <div class="ds-categories" aria-label="Solar product categories">${categories.map(c=>`<a href="#/search?search=${c.search}" class="ds-category" data-ds-category="${c.slug}"><span class="ds-visual">${artwork(c)}</span><strong>${c.title}${icon('arrow')}</strong><span class="ds-category-description">${c.description}</span></a>`).join('')}<p class="ds-image-explanation">Published listings supply the product photos. Category illustrations fill any gaps.</p></div></div>
      <div class="ds-system-guide">
        <details class="ds-support" ${desktop?'open':''}><summary>Understand solar systems & benefits <span aria-hidden="true">+</span></summary><section class="ds-systems" aria-labelledby="ds-systems-title"><h3 id="ds-systems-title">Which type of solar system?</h3><div>${[['On-Grid Solar','Works with your usual electricity connection (the grid).'],['Off-Grid Solar','Designed to work without a grid connection. Equipment must be chosen for your energy needs.'],['Hybrid Solar','Combines a grid connection with batteries or other compatible equipment, depending on the design.']].map(([title,description])=>`<article><h4>${title}</h4><p>${description}</p></article>`).join('')}</div></section>
        <ul class="ds-benefits" aria-label="Potential benefits of solar">${[['wallet','May reduce electricity bills'],['box','More control over your energy, depending on the system'],['leaf','Electricity from a renewable source'],['home','Options for different properties and energy needs']].map(([symbol,text])=>`<li>${icon(symbol)}<span>${text}</span></li>`).join('')}</ul><p class="ds-limits">Savings depend on your site, equipment and usage. Solar does not automatically provide power during a power cut. Ask your provider about suitable backup equipment.</p></details>
        <section class="ds-brands" data-lp-reveal aria-labelledby="ds-brands-title"><div class="ds-brand-heading"><h3 id="ds-brands-title">Brands powering your possibilities</h3><span data-ds-pause-slot><button type="button" data-ds-pause aria-controls="ds-brand-belt" aria-pressed="false" hidden>Pause brand motion</button></span></div><div data-ds-brands><p class="ds-brand-state">Brand names load from published catalogue records when this section is in view.</p></div></section>
        <div class="ds-footer"><p class="ds-status" data-ds-status role="status" aria-live="polite">Explore categories. Listings may be empty.</p><span data-ds-retry-slot><button type="button" class="ds-retry" data-ds-retry hidden>Try catalogue again</button></span></div>
      </div>
    </div>`;
  }
  function safeImage(value) {
    if(typeof value!=='string'||value.length>500)return '';
    try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&/\.(png|jpe?g|webp)$/i.test(url.pathname)?url.href:'';}catch{return '';}
  }
  function products(value) {
    if(!Array.isArray(value?.items))throw new Error('Invalid public catalogue response.');
    return value.items.slice(0,30).filter(p=>p&&typeof p==='object').map(p=>({category_id:p.category_id,subcategory_id:p.subcategory_id,brand:typeof p.brand==='string'?p.brand.trim().slice(0,100):'',name:typeof p.name==='string'?p.name.slice(0,200):'Published product',image:(Array.isArray(p.image_urls)?p.image_urls:[]).map(safeImage).find(Boolean)||''}));
  }
  function activeCategories(value) {
    if(!Array.isArray(value?.categories))throw new Error('Invalid category response.');
    return value.categories.slice(0,200).filter(c=>c&&uuid(c.id)&&typeof c.slug==='string'&&c.kind==='product').map(c=>({id:c.id,slug:c.slug}));
  }
  function brandNames(items) {
    const names=new Map();
    items.forEach(p=>{if(p.brand&&!names.has(p.brand.toLocaleLowerCase()))names.set(p.brand.toLocaleLowerCase(),p.brand);});
    return [...names.values()].sort((a,b)=>a.localeCompare(b)).slice(0,12);
  }
  function paint(data) {
    if(!panel?.isConnected)return;
    categories.forEach(c=>{
      const anchor=panel.querySelector(`[data-ds-category="${c.slug}"]`),category=data.categories.find(item=>item.slug===c.slug);
      anchor.setAttribute('href','#/search?'+(category?'category='+category.id:'search='+c.search));
      const product=category?data.products.find(p=>(p.category_id===category.id||p.subcategory_id===category.id)&&p.image):null;
      const visual=anchor.querySelector('.ds-visual');
      visual.innerHTML=product?`<img class="ds-published-image" src="${e(product.image)}" alt="${e(product.name)} — image from a published listing" width="240" height="140" decoding="async" referrerpolicy="no-referrer"><small class="ds-image-note">Published listing image</small>`:artwork(c);
    });
    const brands=brandNames(data.products),slot=panel.querySelector('[data-ds-brands]'),motion=brands.length>=6;
    panel.querySelector('[data-ds-pause]').hidden=!motion;
    panel.querySelector('[data-ds-pause]').setAttribute('aria-pressed',String(paused));
    panel.querySelector('[data-ds-pause]').textContent=paused?'Resume brand motion':'Pause brand motion';
    if(brands.length){
      const first=brands.map(name=>link('/search?brand='+encodeURIComponent(name),e(name),'ds-brand')).join('');
      const duplicate=motion?`<div class="ds-sequence" aria-hidden="true" inert>${brands.map(name=>`<span class="ds-brand">${e(name)}</span>`).join('')}</div>`:'';
      slot.innerHTML=`<div class="ds-belt ${motion?'ds-marquee':''} ${paused?'ds-paused':''}" id="ds-brand-belt" data-ds-belt role="region" aria-label="Brand names from published catalogue listings" tabindex="0"><div class="ds-track"><div class="ds-sequence">${first}</div>${duplicate}</div></div><p class="ds-brand-note">Names from a sample of published listings. No partnership, popularity ranking or endorsement is implied.</p>`;
      const belt=slot.querySelector('.ds-belt');
      if(motion&&belt.clientWidth&&slot.querySelector('.ds-sequence').getBoundingClientRect().width<belt.clientWidth*1.1){belt.classList.remove('ds-marquee');slot.querySelector('.ds-sequence[aria-hidden]')?.remove();panel.querySelector('[data-ds-pause]').hidden=true;}
    }else slot.innerHTML=`<p class="ds-brand-state">${data.productError?'Brand information could not be loaded.':'No brand names are supplied in the loaded public catalogue.'}</p>`;
    panel.querySelector('[data-ds-status]').textContent=data.categoryError||data.productError?'Some catalogue information is unavailable. The marketplace links remain available.':'Explore the public catalogue. Category searches may have no published listings.';
    panel.querySelector('[data-ds-retry]').hidden=!(data.categoryError||data.productError);
    panel.removeAttribute('aria-busy');
  }
  async function load(force=false) {
    if(!panel||loading)return;
    if(!force&&cached&&Date.now()-cached.at<20000){paint(cached);return;}
    const epoch=version;loading=true;
    panel.setAttribute('aria-busy','true');panel.querySelector('[data-ds-status]').textContent='Loading public catalogue images and brands…';
    // These are the same read-only endpoints used by the marketplace, with no tenant/private context.
    const results=await Promise.allSettled([Account.api('/public/categories?page=1').then(activeCategories),Account.api('/public/products?kind=product&page=1').then(products)]);
    if(epoch!==version)return;
    const data={categories:results[0].status==='fulfilled'?results[0].value:[],products:results[1].status==='fulfilled'?results[1].value:[],categoryError:results[0].status==='rejected',productError:results[1].status==='rejected',at:Date.now()};
    // Up to three bounded category samples find images even when the first global page misses a category.
    const missing=categories.map(c=>data.categories.find(item=>item.slug===c.slug)).filter(c=>c&&!data.products.some(p=>(p.category_id===c.id||p.subcategory_id===c.id)&&p.image));
    const samples=await Promise.allSettled(missing.map(c=>Account.api('/public/products?category='+c.id+'&page=1').then(products)));
    if(epoch!==version)return;
    samples.forEach(result=>{if(result.status==='fulfilled')data.products.push(...result.value);});
    cached=data;loading=false;paint(data);
  }
  function pause() {
    const button=panel?.querySelector('[data-ds-pause]');
    if (!button) return;
    paused=!paused;
    panel.querySelector('.ds-belt')?.classList.toggle('ds-paused',paused);
    button.setAttribute('aria-pressed',String(paused));
    button.textContent=paused?'Resume brand motion':'Pause brand motion';
  }
  function retry() { void load(true); }
  function cleanup() {version++;controller?.abort();controller=null;panel=null;loading=false;}
  function mount() {
    cleanup();panel=document.getElementById('solar-discovery-guide');if(!panel)return;
    controller=new AbortController();const {signal}=controller;
    panel.addEventListener('click',event=>{
      if (event.target.closest('[data-ds-enhanced]')) return;
      if (event.target.closest('[data-ds-pause]')) pause();
      if (event.target.closest('[data-ds-retry]')) retry();
    },{signal});
    panel.addEventListener('error',event=>{
      const image=event.target;
      if(!image.matches?.('.ds-published-image'))return;
      const card=image.closest('[data-ds-category]'),c=categories.find(item=>item.slug===card.dataset.dsCategory);
      card.querySelector('.ds-visual').innerHTML=artwork(c);
    },{capture:true,signal});
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect();
          void load();
        }
      });
      observer.observe(panel);
      signal.addEventListener('abort', () => observer.disconnect(), {once:true});
    } else {
      void load();
    }
    const breakpoint=matchMedia('(min-width: 1000px)');
    breakpoint.addEventListener('change',()=>{panel.querySelector('.ds-support').open=breakpoint.matches;if(cached&&!panel.hidden)paint(cached);},{signal});
  }
  return {markup,mount,cleanup,pause,retry};
})();
