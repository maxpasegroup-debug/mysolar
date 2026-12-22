/* Presentation over the published catalogue. No sample stock, prices or seller records. */
window.SolarMarketplace=(()=>{
 const routeLocation = globalThis.SolarNavigation || globalThis.location;
 I18n.register('ml',{'Find Solar Products':'സോളാർ ഉൽപ്പന്നങ്ങൾ കണ്ടെത്തൂ',"Choose what you need. We'll help you find the right seller.":'നിങ്ങൾക്ക് വേണ്ടത് തിരഞ്ഞെടുക്കൂ. വിൽപ്പനക്കാരനെ കണ്ടെത്താൻ സഹായിക്കാം.','What are you looking for?':'നിങ്ങൾ എന്താണ് അന്വേഷിക്കുന്നത്?','Solar Panels':'സോളാർ പാനലുകൾ','Solar Inverters':'സോളാർ ഇൻവെർട്ടറുകൾ','Solar Batteries & Storage':'സോളാർ ബാറ്ററികളും സംഭരണവും','Complete Solar Systems':'സമ്പൂർണ സോളാർ സംവിധാനങ്ങൾ','Solar Water Heating':'സോളാർ ജലതാപനം','Mounting Structures & Accessories':'മൗണ്ടിങ് ഘടനകളും അനുബന്ധങ്ങളും','Solar Electrical Components':'സോളാർ വൈദ്യുത ഘടകങ്ങൾ','Solar Lighting & Pumps':'സോളാർ ലൈറ്റുകളും പമ്പുകളും','Your location':'നിങ്ങളുടെ സ്ഥലം','Choose your delivery PIN':'നിങ്ങളുടെ പിൻ കോഡ് നൽകൂ','Six-digit PIN code':'ആറക്ക പിൻ കോഡ്','Show sellers serving this PIN':'ഈ പ്രദേശത്തെ വിൽപ്പനക്കാരെ കാണൂ','Apply filters':'ഫിൽട്ടറുകൾ പ്രയോഗിക്കൂ','Clear filters':'ഫിൽട്ടറുകൾ നീക്കൂ','Category':'വിഭാഗം','All categories':'എല്ലാ വിഭാഗങ്ങളും','Brand':'ബ്രാൻഡ്','Price information':'വില വിവരം','All prices':'എല്ലാ വിലകളും','Price available':'വില ലഭ്യമാണ്','Ask for a price':'വില ചോദിക്കൂ','Availability':'ലഭ്യത','Any availability':'എല്ലാ ലഭ്യതയും','Available products':'ലഭ്യമായ ഉൽപ്പന്നങ്ങൾ','Products serving your location':'നിങ്ങളുടെ പ്രദേശത്തേക്ക് ലഭിക്കുന്ന ഉൽപ്പന്നങ്ങൾ','See Sellers':'വിൽപ്പനക്കാരെ കാണൂ','View product details':'ഉൽപ്പന്ന വിവരം കാണൂ','Published seller offers':'പ്രസിദ്ധീകരിച്ച വിൽപ്പന ഓഫറുകൾ','Clear Search':'തിരച്ചിൽ മായ്ക്കൂ','No products here yet':'ഇവിടെ ഉൽപ്പന്നങ്ങൾ ഇതുവരെ ലഭ്യമല്ല','No matching products found':'അനുയോജ്യമായ ഉൽപ്പന്നങ്ങൾ കണ്ടെത്തിയില്ല','No products found for this location':'ഈ പ്രദേശത്തേക്ക് ഉൽപ്പന്നങ്ങൾ കണ്ടെത്തിയില്ല','Not sure what you need?':'എന്താണ് വേണ്ടതെന്ന് അറിയില്ലേ?','Help me choose':'തിരഞ്ഞെടുക്കാൻ സഹായിക്കൂ','Choose a product':'ഉൽപ്പന്നം തിരഞ്ഞെടുക്കൂ','Find nearby sellers':'പ്രദേശത്തെ വിൽപ്പനക്കാരെ കണ്ടെത്തൂ','Compare prices':'വിലകൾ താരതമ്യം ചെയ്യൂ','Request a quote':'വിലനിർദ്ദേശം ചോദിക്കൂ','Request a Quote':'വിലനിർദ്ദേശം ചോദിക്കൂ','Try again':'വീണ്ടും ശ്രമിക്കൂ','Products could not be loaded.':'ഉൽപ്പന്നങ്ങൾ ലോഡ് ചെയ്യാനായില്ല.'});
 I18n.register('hi',{'Find Solar Products':'सोलर उत्पाद खोजें',"Choose what you need. We'll help you find the right seller.":'अपनी ज़रूरत चुनें। हम विक्रेता ढूँढने में मदद करेंगे।','What are you looking for?':'आप क्या खोज रहे हैं?','Solar Panels':'सोलर पैनल','Solar Inverters':'सोलर इन्वर्टर','Solar Batteries & Storage':'सोलर बैटरियाँ और भंडारण','Complete Solar Systems':'संपूर्ण सोलर सिस्टम','Solar Water Heating':'सोलर जल तापन','Mounting Structures & Accessories':'माउंटिंग संरचनाएँ और सहायक उपकरण','Solar Electrical Components':'सोलर विद्युत पुर्जे','Solar Lighting & Pumps':'सोलर लाइट और पंप','Your location':'आपका स्थान','Choose your delivery PIN':'डिलीवरी का पिन कोड चुनें','Six-digit PIN code':'छह अंकों का पिन कोड','Show sellers serving this PIN':'इस क्षेत्र के विक्रेता दिखाएँ','Apply filters':'फ़िल्टर लगाएँ','Clear filters':'फ़िल्टर हटाएँ','Category':'श्रेणी','All categories':'सभी श्रेणियाँ','Brand':'ब्रांड','Price information':'कीमत की जानकारी','All prices':'सभी कीमतें','Price available':'कीमत उपलब्ध है','Ask for a price':'कीमत पूछें','Availability':'उपलब्धता','Any availability':'सभी उपलब्धताएँ','Available products':'उपलब्ध उत्पाद','Products serving your location':'आपके क्षेत्र में उपलब्ध उत्पाद','See Sellers':'विक्रेता देखें','View product details':'उत्पाद विवरण देखें','Published seller offers':'प्रकाशित विक्रेता ऑफ़र','Clear Search':'खोज हटाएँ','No products here yet':'यहाँ अभी उत्पाद नहीं हैं','No matching products found':'कोई मेल खाते उत्पाद नहीं मिले','No products found for this location':'इस क्षेत्र के लिए उत्पाद नहीं मिले','Not sure what you need?':'क्या चाहिए यह तय नहीं है?','Help me choose':'चुनने में मदद करें','Choose a product':'उत्पाद चुनें','Find nearby sellers':'क्षेत्र के विक्रेता खोजें','Compare prices':'कीमतों की तुलना करें','Request a quote':'कोटेशन माँगें','Request a Quote':'कोटेशन माँगें','Try again':'फिर कोशिश करें','Products could not be loaded.':'उत्पाद लोड नहीं हो सके।'});
 const e=value=>escapeHTML(value??''),s=key=>e(t(key)),q=()=>new URLSearchParams(routeLocation.hash.split('?')[1]||'');
 const comparedIds=()=>[...new Set((q().get('compare')||'').split(',').filter(Boolean))].slice(0,3);
 let owner=null,context=null,contextPending=false;
 let translatedSearch, translatedFilters;
 const label=(category,key='name')=>category['localized_'+(key==='name'?'names':'descriptions')]?.[locale]||t(category[key]||'');
 function target(changes={},resetPage=true){const next=q();next.delete('view');for(const [key,value] of Object.entries(changes)){if(value)next.set(key,value);else next.delete(key);}if(resetPage)next.delete('page');return '/search'+(next.size?'?'+next:'');}
 function resultsSelected(params=q()){
  if(params.has('view'))return params.get('view')==='results';
  return params.size>0;
 }
 function switchPanel(results){
  const params=q();
  params.delete('view');
  if(results!==resultsSelected(params))params.set('view',results?'results':'search');
  Account.navigate('/search'+(params.size?'?'+params:''));
 }
 function go(changes){
  let next=target(changes);
  if(document.querySelector('.customer-desktop-shell .solar-marketplace')){
   if(next==='/search')next+='?view=results';
   if(routeLocation.hash==='#'+next){
    document.getElementById('sm-results-title')?.focus({preventScroll:true});
    return;
   }
  }
  Account.navigate(next);
 }
 const a=(url,title,cls='')=>link(url,s(title)+icon('arrow'),cls);
 function image(category){const slots={panels:0,inverters:1,storage:2,heating:3,mounting:4,electrical:5};const slot=slots[category.discovery_key];
  if(slot!==undefined){const [x,width]=[[15,340],[370,320],[710,370],[1080,380],[1470,380],[1850,322]][slot];return `<div class="sm-category-art" aria-hidden="true"><svg viewBox="${x} 105 ${width} 490" focusable="false"><defs><clipPath id="sm-clip-${e(category.id)}"><rect x="${x}" y="105" width="${width}" height="490"/></clipPath></defs><image href="/assets/dashboard-category-illustrations.webp" width="2172" height="724" clip-path="url(#sm-clip-${e(category.id)})"/></svg></div>`;}
  if(category.discovery_key==='systems')return '<div class="sm-category-art" aria-hidden="true"><img src="/assets/dashboard-solar-home.webp" alt="" loading="lazy" width="450" height="150"></div>';
  if(category.discovery_key==='lighting-pumps')return '<div class="sm-category-art" aria-hidden="true"><img src="/assets/solar-lighting-pumps.svg" alt="" loading="lazy" width="362" height="240"></div>';
  return `<div class="sm-category-art sm-category-symbol" aria-hidden="true">${icon(category.discovery_key==='systems'?'home':'sun')}</div>`;
 }
 function discoveryHero(){
  const search=q().get('search')||'';
  const draft=translatedSearch?.route===routeLocation.hash && translatedSearch.owner===Account.user?.id
    ? translatedSearch.value : search;
  translatedSearch=undefined;
  const canOpenCatalogue=Account.user&&!Account.businessAccount&&!Account.isDemo();
  const browse=canOpenCatalogue
    ? `<span data-catalogue-launcher>${a('/search','View all products','cd-all-products')}</span>`
    : `<a href="#/search" class="btn secondary sm-browse" data-browse-products>${s('View all products')}${icon('arrow')}</a>`;
  return `<div data-product-discovery><div class="sm-discovery-hero">
    <h1>${s('What are you looking for?')}</h1>
    <div class="sm-discovery-art" aria-hidden="true">
      <img src="/assets/solar-product-studio.webp" alt="" width="1152" height="768" sizes="(max-width: 700px) 42vw, (max-width: 1100px) 36vw, 400px" loading="eager">
      <span class="sm-panel-glint"></span>
    </div>
    <form id="sm-search" class="sm-search" role="search">
      ${icon('search')}<label class="sr-only" for="sm-search-input">${s('Search products')}</label>
      <input id="sm-search-input" type="search" name="search" enterkeyhint="search" maxlength="120" value="${e(draft)}" placeholder="${s('Product, brand or model')}">
      <button class="btn primary sm-search-submit" type="submit">${s('Search')}${icon('arrow')}</button>
    </form>
    <div class="sm-discovery-actions">${browse}${search?a(target({search:''}),'Clear Search','btn secondary sm-clear-search'):''}</div>
  </div></div>`;
 }
 function categories(data){const featured=data.categories.filter(c=>c.discovery_key&&!c.parent_id&&c.has_products!==false).sort((a,b)=>a.display_order-b.display_order);
  if(!featured.length){
   // The public page already shows the results below. The dashboard separates them into swipe panels.
   const emptyCatalogue=Account.user&&!data.total&&!data.categories.some(c=>c.kind==='product'&&c.has_products);
   return `<section id="marketplace-categories">${discoveryHero()}<div data-category-grid>${emptyCatalogue?'<div data-empty-catalogue></div>':''}</div></section>`;
  }
  const heading=Account.user ? `<h2 class="sm-category-title">${e(CustomerLocale.text('Explore by category'))}</h2>` : '';
  return `<section id="marketplace-categories">${discoveryHero()}<div data-category-grid>${heading}<div class="sm-categories">${featured.map(c=>link(target({category:c.id}),`${image(c)}<div><h3>${e(label(c))}</h3><p>${e(label(c,'description'))}</p><span class="sm-round-arrow">${icon('arrow')}</span></div>`,'sm-category'+(q().get('category')===c.id?' is-selected':'' )).replace('<a ',q().get('category')===c.id?'<a aria-current="true" ':'<a ')).join('')}</div></div></section>`;
 }
 function guidedEnquiry(){const params=new URLSearchParams({guided:'1'});for(const key of ['state','district','pin','area'])if(q().get(key))params.set(key,q().get(key));return '/customer/enquiry/new?'+params;}
 function request(url=guidedEnquiry()){return a(url,'Request a Quote','btn primary');}
 function filters(data) {
  const applied=q(),names=['category','brand','price','availability','sellers'];
  const count=names.filter(name=>applied.get(name)).length;
  const draft=translatedFilters?.route===routeLocation.hash && translatedFilters.owner===Account.user?.id ? translatedFilters : null;
  translatedFilters=null;
  const values=draft?.values || applied;
  function selectField(name,title,options) {
   return `<label>${s(title)}<select name="${name}">${options.map(([value,text,unavailable])=>
    `<option value="${e(value)}"${unavailable?' data-unavailable':''}${values.get(name)===value?' selected':''}>${e(text)}</option>`).join('')}</select></label>`;
  }
  return `<div data-product-filters><details class="sm-filters" data-applied-count="${count}" ${(draft?.open ?? (!Account.user && count>0))?'open':''}>
   <summary><img src="/assets/my-solar-mark.svg" alt="" width="26" height="16">${s('Filters')}</summary>
   <form id="sm-filters">
    ${selectField('category','Category',[['',t('All categories')],...data.categories
      .filter(c=>c.has_products!==false||c.id===values.get('category'))
      .map(c=>[c.id,(c.parent_id?'↳ ':'')+label(c),c.has_products===false])])}
    <label>${s('Brand')}<input name="brand" maxlength="100" value="${e(values.get('brand')||'')}"></label>
    ${selectField('price','Price information',[['','All prices'],['price_available','Price available'],['request_quote','Ask for a price'],['contact_distributor','Contact distributor']].map(([v,key])=>[v,t(key)]))}
    ${selectField('availability','Availability',[['','Any availability'],['in_stock','In stock — seller supplied'],['on_request','Available on request'],['out_of_stock','Currently unavailable']].map(([v,key])=>[v,t(key)]))}
    <label class="checkbox-label"><input type="checkbox" name="sellers" value="available" ${values.has('sellers')?'checked':''}>${s('With seller offers')}</label>
    <button class="btn primary" type="submit">${s('Apply filters')}</button>${a('/search','Clear filters','text-link')}
   </form></details></div>`;
 }
 function locationPanel(){const params=q(),saved=context?.location,pin=params.get('pin')||saved?.pin||'',selected=['state','district','pin','area'].some(k=>params.has(k));return `<section class="sm-location"><div>${icon('pin')}<div><strong>${s('Your location')}</strong><span>${e(selected?[params.get('district'),params.get('state'),params.get('pin'),params.get('area')].filter(Boolean).join(', '):saved?[saved.district,saved.state,saved.pin].filter(Boolean).join(', '):t('Choose your delivery PIN'))}</span></div>${selected?a(target({state:'',district:'',pin:'',area:''}),'Clear location','text-link'):''}</div><form id="sm-location"><label class="sr-only" for="sm-pin">${s('Six-digit PIN code')}</label><input id="sm-pin" name="pin" required autocomplete="postal-code" inputmode="numeric" aria-describedby="sm-delivery-pin-status" pattern="[1-9][0-9]{5}" maxlength="6" value="${e(pin)}" placeholder="${s('Six-digit PIN code')}"><span data-delivery-pin-control></span><button class="btn secondary" type="submit">${s('Show sellers serving this PIN')}</button></form><small>${s('Matches published service areas. Exact distance and live stock are not verified.')}${!selected&&saved?' '+s('Saved from your latest enquiry; not applied until you choose it.'):''}</small></section>`;}
 function offerPreview(offer) {
  const priced=offer.price_mode==='price_available' && offer.price_paise!=null;
  const amount=priced && new Intl.NumberFormat(locale+'-IN',{
   style:'currency',currency:offer.currency||'INR',minimumFractionDigits:Number(offer.price_paise)%100===0?0:2,maximumFractionDigits:2
  }).format(Number(offer.price_paise)/100);
  const tax=({inclusive:'Tax included',exclusive:'Tax extra',exempt:'Seller reports tax exemption'})[offer.tax_mode]||'Tax information not supplied';
  const availability=({in_stock:'In stock — seller supplied',out_of_stock:'Currently unavailable',on_request:'Available on request',service_available:'Service available'})[offer.availability]||'Availability not supplied';
  return `<li><div class="sm-offer-price-row">${priced
   ? `<p class="sm-listing-price"><b>${e(amount)}</b>${offer.price_unit?` <span>/ ${s(offer.price_unit)}</span>`:''}</p><small>${s(offer.estimated?'Estimated price':'Seller price')}</small>`
   : `<strong>${s(offer.price_mode==='contact_distributor'?'Contact distributor':'Ask for a price')}</strong>`}
   </div><p class="sm-listing-seller">${icon('users')}${e(offer.seller_name)}</p>
   <p class="sm-listing-terms">${s(availability)} <span aria-hidden="true">·</span> ${s(tax)}</p></li>`;
 }
 function product(item,category) {
  const params=new URLSearchParams();
  for(const key of ['state','district','pin','area'])if(q().get(key))params.set(key,q().get(key));
  const quote=new URLSearchParams(params);quote.set('productId',item.id);
  params.set('id',item.id);
  const details='/product?'+params,selected=comparedIds(),checked=selected.includes(item.id);
  const [family,variant]=item.name.split(' · ');
  const seedDescription=variant && `Generic ${variant} configuration of ${family.toLowerCase()}.`;
  const description=item.description && item.description!==seedDescription ? item.description : '';
  const specs=Object.entries(item.attributes||{}).slice(0,3).map(([key,value])=>{
   const field=item.attribute_schema?.[key],measurement=[value,field?.unit].filter(v=>v!=null && v!=='').join(' ');
   return measurement===variant?'':`<li>${e(t(field?.label||key))}: ${e(measurement)}</li>`;
  }).join('');
  const categoryLabel=category?label(category):t(item.category_name||'');
  const photo={name:item.name,image_urls:item.image_urls,category_discovery_key:category?.discovery_key||item.category_discovery_key};
  const preview=item.image_urls?.[0]
   ? `<img src="${e(item.image_urls[0])}" alt="" loading="lazy" referrerpolicy="no-referrer">`
   : category?image({...category,id:'listing-'+item.id}):'';
  const offerCount=item.offer_count??0,identity=[item.brand,item.model].filter(Boolean).join(' · ');
  return `<article class="sm-product">
   <div class="sm-listing-topline"><span class="sm-listing-category">${e(categoryLabel)}</span>
    <label class="sm-compare-choice"><input type="checkbox" data-sm-compare="${e(item.id)}" aria-label="${s('Compare this product')} · ${e(item.name)}" ${checked?'checked':''} ${!checked&&selected.length>=3?'disabled':''}>${s('Compare')}</label></div>
   <div class="sm-product-media" data-listing-picture="${e(JSON.stringify(photo))}">${preview}</div>
   <div class="sm-listing-copy"><h3>${link(details,e(item.name))}</h3>
    ${identity?`<p class="sm-listing-identity">${e(identity)}</p>`:''}
    ${description?`<p>${e(description)}</p>`:''}${specs?`<ul class="sm-listing-specs">${specs}</ul>`:''}</div>
   <div class="sm-listing-offers"><div class="sm-listing-offer-heading"><span>${s('Published seller offers')}</span><b>${e(offerCount)}</b></div>
    ${item.offer_previews?.length?`<ul class="sm-offer-previews">${item.offer_previews.map(offerPreview).join('')}</ul>`:
      !offerCount?`<p class="sm-listing-no-offers">${s('No published seller offers yet. You can request a quote.')}</p>`:''}</div>
   <div class="sm-product-actions">${a(details,offerCount?'See Sellers':'View product details','btn primary')}${a('/customer/enquiry/new?'+quote,'Get a Quote','btn secondary')}</div>
  </article>`;
 }
 function comparisonTray(){const ids=comparedIds();if(!ids.length)return '';const selection=ids.length===1?`<p>${s('Select one more product to compare specifications and seller offers. You can compare up to three.')}</p>`:`<p>${e(t('{count} products selected. Compare the supplied specifications and published seller offers.').replace('{count}',String(ids.length)))}</p>${a('/products/compare?'+new URLSearchParams({ids:ids.join(','),...Object.fromEntries(['state','district','pin','area'].filter(key=>q().get(key)).map(key=>[key,q().get(key)]))}),'Compare selected products','btn primary')}`;return `<aside class="sm-compare-tray" aria-live="polite">${selection}${a(target({compare:''},false),'Clear selection','text-link')}</aside>`;}
 function empty(data){
  const params=q(), location=data.locationFiltered, keyword=params.get('search')||params.get('brand');
  const title=location?'No products found for this location':keyword?'No matching products found':'No products here yet';
  const message=location?"You can request a quote and we'll help you find an available seller.":keyword?
   'Try a different word or choose another category.':"No published products are available yet. You can still ask us for help.";
  return `<section class="sm-empty sm-empty-products">
   <span class="sm-empty-art" aria-hidden="true">
    <img src="/assets/solar-models/panels.webp" alt="" width="660" height="500" loading="lazy">
   </span>
   <h3>${s(title)}</h3><p>${s(message)}</p>
   <div>${params.size?a('/search','Clear Search','btn secondary'):''}${request()}</div>
  </section>`;
 }
 function help(){return `<aside class="sm-help"><div>${icon('sun')}<h2>${s('Not sure what you need?')}</h2><p>${s("Tell us what you want to power. We'll help you find the right solar solution.")}</p>${a(guidedEnquiry(),'Help me choose','btn primary')}</div><div><img src="/assets/dashboard-support-agent.webp" alt="" width="82" height="123" loading="lazy"><h3>${s('Talk to our team')}</h3><p>${s('Get help with solar products and enquiries.')}</p>${context?.support?.phone&&/^\+[1-9]\d{7,14}$/.test(context.support.phone)?`<a class="btn secondary sm-help-contact" href="tel:${e(context.support.phone)}">${s('Call Now')}</a>`:`<a class="btn secondary sm-help-contact" href="/support">${s('Contact Us')}</a>`}</div></aside>`;}
 function guide(){return `<section class="sm-guide"><h2>${s('How it works?')}</h2><ol>${[['box','Choose a product','Browse solar products and their supplied specifications.'],['users','Find sellers for your area','Check who serves your selected PIN. Results are not ranked by travel distance.'],['compare','Compare prices','Review separate offers, units and terms.'],['file','Request a quote','Send your needs through your customer account.']].map(([symbol,title,description],i)=>`<li>${icon(symbol)}<div><strong>${i+1}. ${s(title)}</strong><p>${s(description)}</p></div></li>`).join('')}</ol></section>`;}
 function updateContextPanels(){
  if(currentPath!=='/search')return;
  const root=document.querySelector('.solar-marketplace');if(!root)return;
  const template=document.createElement('template');template.innerHTML=locationPanel();
  const label=root.querySelector('.sm-location>div'),freshLabel=template.content.querySelector('.sm-location>div');
  if(label&&!label.contains(document.activeElement))label.replaceWith(freshLabel);
  const hint=root.querySelector('.sm-location>small');if(hint)hint.textContent=template.content.querySelector('.sm-location>small').textContent;
  const input=root.querySelector('#sm-pin'),freshInput=template.content.querySelector('#sm-pin');
  if(input&&input!==document.activeElement&&!input.dataset.userEdited&&input.value===input.defaultValue){input.value=freshInput.value;input.defaultValue=freshInput.value;}
  template.innerHTML=help();const contact=root.querySelector('.sm-help-contact'),freshContact=template.content.querySelector('.sm-help-contact');
  if(contact&&freshContact){contact.href=freshContact.href;contact.textContent=freshContact.textContent;}
 }
 document.addEventListener('input',event=>{if(event.target.id==='sm-pin')event.target.dataset.userEdited='true';});
 function loadContext(){const id=Account.user?.id||null;if(owner!==id){owner=id;context=null;contextPending=false;}if(!id||context||contextPending)return;contextPending=true;Account.api('/customer/experience/marketplace-context').then(value=>{if(owner===id&&Account.user?.id===id){context=value;updateContextPanels();}}).catch(()=>{if(owner===id)context={location:null};}).finally(()=>{if(owner===id)contextPending=false;});}
 function page(data){
  loadContext();
  const categoriesById=new Map(data.categories.map(c=>[c.id,c]));
  const selected=categoriesById.get(q().get('category'));
  const query=q().get('search');
  const summary=[selected&&label(selected),query&&'“'+query+'”',q().get('brand')].filter(Boolean).join(' · ');
  return `<div class="solar-marketplace">${categories(data)}<div class="sm-content"><div>${locationPanel()}${filters(data)}<section><div class="sm-section-title"><h2 id="sm-results-title" tabindex="-1" aria-live="polite">${s(data.locationFiltered?'Products from sellers serving your PIN':'Published products')}${summary?' · '+e(summary):''}</h2><span>${e(data.total)} ${s(data.total===1&&locale==='en'?'product':'products')}</span>${Account.user?'<div data-edit-search></div>':''}</div>${data.items.length?`<p class="sm-seller-note">${s('Seller-supplied information. Confirm delivery, installation and warranty terms in your quotation.')}</p>`:''}${comparisonTray()}<div class="sm-products">${data.items.map(item=>product(item,categoriesById.get(item.category_id))).join('')}</div>${data.items.length?'':empty(data)}<nav class="sm-pagination" aria-label="${s('Product pages')}">${data.page>1?a(target({page:String(data.page-1)},false),'Previous','btn secondary'):''}${data.page*data.pageSize<data.total?a(target({page:String(data.page+1)},false),'Next','btn secondary'):''}</nav></section></div>${help()}</div>${guide()}</div>`;}
 document.addEventListener('click',event=>{
  const category=event.target.closest('.customer-desktop-shell .sm-category');
  if(category && !event.defaultPrevented && event.button===0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey){
   event.preventDefault();
   go({category:new URLSearchParams(category.hash.split('?')[1]).get('category')});
   return;
  }
  if(!event.target.closest('[data-browse-products]')||q().size||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  const title=document.getElementById('sm-results-title');
  if(title){event.preventDefault();title.focus({preventScroll:true});title.scrollIntoView({block:'start'});}
 });
 document.addEventListener('submit',event=>{const form=event.target;if(!['sm-search','sm-location','sm-filters'].includes(form.id))return;event.preventDefault();const values=Object.fromEntries(new FormData(form));if(form.id==='sm-location')go({...values,state:'',district:'',area:''});else if(form.id==='sm-filters')go({category:'',brand:'',price:'',availability:'',sellers:'',...values});else go({search:values.search.trim()});});
 function setCompared(id, selected){
  const ids=comparedIds();
  if(ids.includes(id)===selected||selected&&ids.length>=3)return;
  const updated=selected?[...ids,id]:ids.filter(value=>value!==id);
  const search=target({compare:updated.join(',')},false);
  // Comparison is local UI state. Update synchronously so rapid toggles share the same selection.
  const address=new URL(location.href);
  if(address.hash)address.hash=search;
  else address.search=search.slice('/search'.length);
  history.pushState(null,'',address);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
 }
 document.addEventListener('change',event=>{
  const input=event.target.closest('input[data-sm-compare]');
  if(!input||input.closest('[data-managed-compare]'))return;
  setCompared(input.dataset.smCompare,input.checked);
 });
 function updateComparison(previousHash, event){
  const root=document.querySelector('.solar-marketplace'),grid=root?.querySelector('.sm-products');
  if(!grid||previousHash?.split('?')[0]!=='#/search')return false;
  const previous=new URLSearchParams(previousHash.split('?')[1]||''),next=q();
  if(previous.get('compare')===next.get('compare'))return false;
  previous.delete('compare');next.delete('compare');
  if(previous.toString()!==next.toString())return false;

  const ids=comparedIds(),tray=root.querySelector('.sm-compare-tray'),active=document.activeElement;
  const focusInTray=tray?.contains(active),checkedId=active?.dataset.smCompare;
  const visibleCard=Array.from(grid.children).find(card=>card.getBoundingClientRect().bottom>0);
  const anchor=active?.closest('.sm-product')||visibleCard;
  const anchorTop=anchor?.getBoundingClientRect().top;
  const trayAbove=document.getElementById('sm-results-title')?.getBoundingClientRect().bottom<0;
  const restoredScroll=event.isTrusted&&history.scrollRestoration==='auto'?window.scrollY:null;

  const markup=comparisonTray();
  if(tray)tray.outerHTML=markup;
  else if(markup)grid.insertAdjacentHTML('beforebegin',markup);
  for(const link of root.querySelectorAll('.sm-category, .sm-clear-search, .sm-location .text-link, .sm-pagination a')){
    const href=link.getAttribute('href');
    if(!href?.startsWith('#/search'))continue;
    const params=new URLSearchParams(href.split('?')[1]||'');
    if(ids.length)params.set('compare',ids.join(','));else params.delete('compare');
    link.href='#/search'+(params.size?'?'+params:'');
  }
  const checkboxes=Array.from(grid.querySelectorAll('input[data-sm-compare]'));
  for(const input of checkboxes){
    if(input.closest('[data-managed-compare]'))continue;
    input.checked=ids.includes(input.dataset.smCompare);
    input.disabled=ids.length>=3&&!input.checked;
  }
  window.dispatchEvent(new Event('product-comparison-change'));
  if(focusInTray||checkedId&&ids.length>=3&&!ids.includes(checkedId)){
    const replacement=focusInTray&&root.querySelector('.sm-compare-tray a.'+(active.classList.contains('text-link')?'text-link':'primary'));
    // HeroUI commits the newly enabled inputs after receiving the selection update.
    queueMicrotask(()=>{
      if(!root.isConnected||document.activeElement!==active&&document.activeElement!==document.body)return;
      const checkbox=checkboxes.find(input=>!input.disabled);
      (replacement||checkbox||document.getElementById('sm-results-title'))?.focus({preventScroll:true});
    });
  }
  // Native fragment history has already restored the scroll offset saved for this entry.
  if(restoredScroll!==null)window.scrollTo({top:restoredScroll,behavior:'instant'});
  else if(anchor&&trayAbove){
    const delta=anchor.getBoundingClientRect().top-anchorTop;
    if(Math.abs(delta)>1)window.scrollBy({top:delta,behavior:'instant'});
  }
  return true;
 }
 function updateLanguage(){
  const root=document.querySelector('.solar-marketplace');
  const keyword=root.querySelector('#sm-search-input');
  // Initialize the replacement HeroUI input with the text the customer is still editing.
  if(keyword)translatedSearch={route:routeLocation.hash,owner:Account.user?.id,value:keyword.value};
  const filterForm=root.querySelector('#sm-filters');
  if(filterForm){
   const toggle=root.querySelector('[data-product-filters-toggle]');
   translatedFilters={route:routeLocation.hash,owner:Account.user?.id,values:new URLSearchParams(new FormData(filterForm)),
    open:toggle ? toggle.getAttribute('aria-expanded')==='true' : filterForm.closest('details').open};
  }
  const values=[...root.querySelectorAll('form input,form select')].filter(field=>field!==keyword && field.form && field.name && field.form!==filterForm)
    .map(field=>({form:field.form.id,name:field.name,value:field.value,checked:field.checked}));
  const active=document.activeElement?.id;
  render();
  for(const saved of values){
    const field=document.getElementById(saved.form)?.elements.namedItem(saved.name);
    if(field){field.value=saved.value;if(field.type==='checkbox')field.checked=saved.checked;}
  }
  if(active)document.getElementById(active)?.focus({preventScroll:true});
 }
 function error(message){return `<section class="sm-empty" role="alert"><h2>${s('Products could not be loaded.')}</h2><p>${e(message)}</p><button class="btn secondary" type="button" data-account-action="refresh">${s('Try again')}</button></section>`;}
 return {page,resultsSelected,switchPanel,chooseCategory:category=>go({category,search:''}),updateLanguage,error,setCompared,updateComparison,comparisonKey:()=>comparedIds().join(',')};
})();
