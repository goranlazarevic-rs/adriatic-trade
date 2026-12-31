(()=>{
  const minimaxStage=location.hostname==='adriatic-trade-minimax-staging.lakifinance.workers.dev';
  const API=minimaxStage?location.origin:'https://adriatic-trade-orders.lakifinance.workers.dev';
  const KEY=minimaxStage?'at_minimax_stage_token':'at_admin_token';
  const LOCAL_IPS_AT_HANDOVER='Lična dostava — IPS pri preuzimanju';
  const LOCAL_IPS_PAYMENTS=['Lična dostava — IPS na račun','Lična dostava — uplata na račun (NBS IPS QR)',LOCAL_IPS_AT_HANDOVER];
  const LOCAL_BANK_PAYMENT='Lična dostava — uplata na račun';
  const LOCAL_BANK_PAYMENTS=[...LOCAL_IPS_PAYMENTS,LOCAL_BANK_PAYMENT];
  const BEX_TRACKING_URL='https://bexexpress.rs/pracenje-posiljke';
  const isBexCourier=value=>['bex','bexexpress'].includes(String(value??'').trim().toLowerCase().replace(/\s+/g,''));
  const DISPATCH_ORIGIN='Bulevar oslobođenja 30A, kancelarija 15, Novi Sad';
  const login=document.querySelector('[data-admin-login]');
  const app=document.querySelector('[data-admin-app]');
  const loginForm=document.querySelector('[data-admin-login-form]');
  const tokenInput=document.querySelector('[data-admin-token]');
  const loginError=document.querySelector('[data-admin-login-error]');
  const logout=document.querySelector('[data-admin-logout]');
  const list=document.querySelector('[data-admin-orders]');
  const detail=document.querySelector('[data-admin-detail]');
  const count=document.querySelector('[data-admin-count]');
  const search=document.querySelector('[data-admin-search]');
  const filter=document.querySelector('[data-admin-filter]');
  const refresh=document.querySelector('[data-admin-refresh]');
  const alertBox=document.querySelector('[data-admin-alert]');
  const inquiryList=document.querySelector('[data-inquiry-list]');
  const inquiryFilter=document.querySelector('[data-inquiry-filter]');
  const inquiryRefresh=document.querySelector('[data-inquiry-refresh]');
  const inquiryWarning=document.querySelector('[data-inquiry-warning]');
  const inquiryError=document.querySelector('[data-inquiry-error]');
  const inquiryUpdated=document.querySelector('[data-inquiry-updated]');
  let inquiries=[];
  let inquiryRequest=0;
  let token=sessionStorage.getItem(KEY)||'';
  let orders=[];
  let selectedId='';
  let timer=null;
  let attention='', orderView='', pageOffset=0, listRequest=0, hasMore=false;
  let dirtyOrder=false, detailRequest=0;
  const pageSize=100;
  let pendingExport=sessionStorage.getItem('at_pending_export')||'';

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const money=v=>new Intl.NumberFormat('sr-RS',{maximumFractionDigits:0}).format(Number(v||0))+' RSD';
  const dt=v=>{if(!v)return '—';try{return new Intl.DateTimeFormat('sr-RS',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Belgrade'}).format(new Date(v))}catch{return v}};
  const statusLabel=s=>({new:'Nova',confirmed:'Potvrđena',shipped:'Poslata',rejected:'Odbijena',cancelled:'Otkazana'}[s]||s);
  const attributionLabels={instagram_paid:'Instagram reklama',instagram_organic:'Instagram organski',instagram_unmarked:'Instagram (neoznačeno)',facebook_paid:'Facebook reklama',facebook_organic:'Facebook organski',facebook_unmarked:'Facebook (neoznačeno)',google_paid:'Google reklama',google_organic:'Google organski',google_unmarked:'Google (neoznačeno)',meta_unmarked:'Meta (neoznačeno)',other:'Drugi izvor',direct_unmarked:'Direktno / bez oznake',unknown:'Nepoznat izvor'};
  const attributionSource=o=>Object.hasOwn(attributionLabels,o?.attribution?.source)?o.attribution.source:'unknown';
  const attributionLabel=o=>attributionLabels[attributionSource(o)];
  function renderMarketingSummary(scope=null){
    const root=document.querySelector('[data-marketing-summary]');if(!root)return;
    const groups=new Map();
    for(const o of orders){
      const source=attributionSource(o),campaign=source==='unknown'?'':String(o.attribution?.campaign||'');
      const key=JSON.stringify([source,campaign]);
      const v=groups.get(key)||{source,campaign,received:0,active:0,delivered:0,paid:0,returned:0,goods:0,paidGoods:0};
      v.received++;
      if(!['rejected','cancelled'].includes(o.status)){v.active++;v.goods+=Number(o.goodsTotal)||0;}
      if(o.operations?.fulfillment==='delivered')v.delivered++;
      if(o.operations?.fulfillment==='returned')v.returned++;
      if(o.operations?.paymentStatus==='paid'){v.paid++;v.paidGoods+=Number(o.goodsTotal)||0;}
      groups.set(key,v);
    }
    root.innerHTML=groups.size?`<div class="admin-stock-table-wrap" role="region" aria-label="Izvori porudžbina" tabindex="0"><table class="admin-stock-table"><thead><tr><th>Izvor / kampanja</th><th>Primljeno</th><th>Aktivno</th><th>Isporučeno</th><th>Naplaćeno</th><th>Vraćeno</th><th>Roba aktivnih</th><th>Roba naplaćenih</th></tr></thead><tbody>${[...groups.values()].map(v=>`<tr><th scope="row">${esc(attributionLabels[v.source])}${v.campaign?`<br><small>${esc(v.campaign)}</small>`:''}</th><td>${v.received}</td><td>${v.active}</td><td>${v.delivered}</td><td>${v.paid}</td><td>${v.returned}</td><td>${esc(money(v.goods))}</td><td>${esc(money(v.paidGoods))}</td></tr>`).join('')}</tbody></table></div>`:'<p>Nema porudžbina za izabrani filter.</p>';
    if(scope)renderCampaignCalculator(root,scope);
  }
  // Cost and traffic are explicitly manual, matched to the same full UTC date range and UTM campaign.
  function campaignKpis(records,source,campaign,visits,spend){
    const matched=records.filter(o=>attributionSource(o)===source&&String(o.attribution?.campaign||'')===campaign);
    const active=matched.filter(o=>!['rejected','cancelled'].includes(o.status));
    const confirmed=active.filter(o=>['confirmed','shipped'].includes(o.status));
    const paid=active.filter(o=>o.operations?.paymentStatus==='paid'&&!['returned','failed'].includes(o.operations?.fulfillment));
    const paidGoods=paid.reduce((sum,o)=>sum+(Number(o.goodsTotal)||0),0);
    const validVisits=Number.isSafeInteger(visits)&&visits>0,validSpend=Number.isFinite(spend)&&spend>0;
    return {received:matched.length,active:active.length,confirmed:confirmed.length,delivered:active.filter(o=>o.operations?.fulfillment==='delivered').length,paid:paid.length,paidGoods,
      costPerOrder:validSpend&&matched.length?spend/matched.length:null,
      costPerPaid:validSpend&&paid.length?spend/paid.length:null,
      conversion:validVisits?matched.length/visits:null,roas:validSpend?paidGoods/spend:null};
  }
  function renderCampaignCalculator(root,scope){
    if(!root?.querySelector)return;
    const result=document.querySelector('[data-campaign-calculator]');if(!result)return;
    if(!scope?.complete){result.innerHTML='<p>Za obračun kampanje izaberite oba datuma u filterima porudžbina, uklonite sve ostale filtere i obezbedite da postoji samo jedna strana rezultata (do 100). Osvežite pregled.</p>';return}
    result.innerHTML=`<p>Period: <strong>${esc(scope.from)} – ${esc(scope.to)} (UTC)</strong>. Unesite podatke iz Meta/GA izveštaja za isti period i UTM kampanju. Podaci se ne čuvaju i nisu automatski preuzeti.</p>
    <div class="admin-toolbar-fields campaign-inputs">
      <div class="field"><label for="campaign-source">Plaćeni izvor</label><select id="campaign-source"><option value="instagram_paid">Instagram reklama</option><option value="facebook_paid">Facebook reklama</option><option value="google_paid">Google reklama</option></select></div>
      <div class="field"><label for="campaign-name">UTM kampanja (tačna oznaka)</label><input id="campaign-name" maxlength="80" placeholder="cvet_soli_decembar_2026"></div>
      <div class="field"><label for="campaign-visits">Posete (ručni unos)</label><input id="campaign-visits" type="number" min="1" step="1" inputmode="numeric"></div>
      <div class="field"><label for="campaign-spend">Trošak reklame u RSD (ručni unos)</label><input id="campaign-spend" type="number" min="0" step="0.01" inputmode="decimal"></div>
    </div><p><small>Obračun koristi isključivo porudžbine sa eksplicitnom oznakom izabrane plaćene kampanje. Nepoznat ili neoznačen izvor nije pripisan; procena može biti nepotpuna zbog saglasnosti. Vrednost naplaćene robe ne uključuje dostavu i nije dobit. Prikaz se resetuje nakon osvežavanja.</small></p><div data-campaign-results role="status" aria-live="polite"></div>`;
    const src=result.querySelector('#campaign-source'),name=result.querySelector('#campaign-name'),visits=result.querySelector('#campaign-visits'),spend=result.querySelector('#campaign-spend'),out=result.querySelector('[data-campaign-results]');
    const calc=()=>{
      const campaign=name.value.trim().toLowerCase();
      if(!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(campaign)){out.textContent='Unesite tačnu UTM oznaku kampanje; neoznačene porudžbine nisu deo obračuna.';return}
      const v=visits.value===''?NaN:Number(visits.value),cost=spend.value===''?NaN:Number(spend.value);
      const k=campaignKpis(orders,src.value,campaign,v,cost);
      const number=n=>n===null?'—':new Intl.NumberFormat('sr-RS',{maximumFractionDigits:2}).format(n);
      out.innerHTML=`<div class="admin-stock-table-wrap" role="region" aria-label="Obračun kampanje" tabindex="0"><table class="admin-stock-table"><tbody>
      <tr><th>Primljeno / aktivno / potvrđeno ili poslato</th><td>${k.received} / ${k.active} / ${k.confirmed}</td></tr>
      <tr><th>Isporučeno / naplaćeno</th><td>${k.delivered} / ${k.paid}</td></tr>
      <tr><th>Naplaćena roba bez dostave</th><td>${esc(money(k.paidGoods))}</td></tr>
      <tr><th>Primljene porudžbine / posete (približno)</th><td>${k.conversion===null?'—':esc(number(k.conversion*100)+'%')}</td></tr>
      <tr><th>Trošak po primljenoj / naplaćenoj porudžbini</th><td>${k.costPerOrder===null?'—':esc(number(k.costPerOrder)+' RSD')} / ${k.costPerPaid===null?'—':esc(number(k.costPerPaid)+' RSD')}</td></tr>
      <tr><th>ROAS na naplaćenoj robi</th><td>${k.roas===null?'—':esc(number(k.roas)+'×')}</td></tr></tbody></table></div>`;
    };
    for(const input of [src,name,visits,spend])input.addEventListener('input',calc);
    calc();
  }
  const chip=s=>`<span class="status-chip status-${esc(s)}">${esc(statusLabel(s))}</span>`;

  async function api(path,options={}){
    const headers=new Headers(options.headers||{});
    headers.set('Authorization','Bearer '+token);
    const requestToken=token;
    const res=await fetch(API+path,{...options,headers,credentials:'omit'});
    let data={};try{data=await res.json()}catch{}
    if(res.status===401){if(token===requestToken){sessionStorage.removeItem(KEY);token='';showLogin('Administratorski ključ nije prihvaćen.')}throw new Error('Unauthorized')}
    if(!res.ok||data.ok===false){const error=new Error(data.error||'Greška pri komunikaciji sa serverom.');error.status=res.status;error.code=data.code;error.step=data.step;error.sku=data.sku;error.upstreamStatus=data.upstreamStatus;throw error;}
    return data;
  }

  const availability=typeof createAvailabilityController==='function'?createAvailabilityController({api,esc,dt,staging:minimaxStage}):null;

  const probe=minimaxStage&&typeof createProbeController==='function'?createProbeController({api,esc,money,onAccepted:async id=>{await loadOrders();const order=await openOrder(id);if(order?.status==='confirmed')switchWorkspace('orders');await availability?.load();}}):null;

  const stock=minimaxStage&&typeof createMinimaxStockController==='function'?createMinimaxStockController({api,esc,dt}):null;

  function showLogin(message=''){
    ++listRequest;clearTimeout(timer);resetDetail();
    availability?.reset();
    probe?.reset();
    stock?.reset();
    resetInquiries();
    login.classList.remove('hidden');app.classList.add('hidden');logout.classList.add('hidden');
    loginError.textContent=message;loginError.classList.toggle('hidden',!message);
  }
  function showApp(){switchWorkspace('orders');stock?.show();login.classList.add('hidden');app.classList.remove('hidden');logout.classList.remove('hidden')}
  function notify(message,type=''){
    alertBox.textContent=message;alertBox.classList.remove('hidden','success');if(type==='success')alertBox.classList.add('success');
    setTimeout(()=>alertBox.classList.add('hidden'),4500);
  }
  const disabledBeforeBusy=new WeakMap();
  function setBusy(el,busy){
    if(!el)return;el.classList.toggle('admin-busy',busy);
    el.querySelectorAll?.('button,input,select,textarea').forEach(x=>{
      if(busy){if(!disabledBeforeBusy.has(x))disabledBeforeBusy.set(x,x.disabled);x.disabled=true;}
      else if(disabledBeforeBusy.has(x)){x.disabled=disabledBeforeBusy.get(x);disabledBeforeBusy.delete(x);}
      // Newly rendered nodes keep their current business-rule disabled state.
    });
  }

  function resetInquiries(){
    inquiryRequest++;inquiries=[];inquiryFilter.value='';inquiryRefresh.disabled=false;
    inquiryList.innerHTML='';inquiryWarning.textContent='';inquiryWarning.classList.add('hidden');
    inquiryError.textContent='';inquiryError.classList.add('hidden');
    inquiryUpdated.textContent='Pregled još nije učitan.';
    inquiryList.setAttribute('aria-busy','false');
  }
  function renderInquiries(){
    const labels={pending:'Čeka slanje',sending:'Slanje u toku',sent:'Prihvaćeno za slanje',attention:'Zahteva proveru'};
    const needsCheck=q=>q.status==='attention'||((q.status==='pending'||q.status==='sending')&&Date.now()-q.created_at>3600000);
    const attentionCount=inquiries.filter(needsCheck).length;
    inquiryWarning.textContent=attentionCount?`${attentionCount} upita zahteva proveru u Resend-u (u poslednjih 100), nezavisno od izabranog filtera. Proverite odmah; sadržaj se briše nakon 24 sata.`:'';
    inquiryWarning.classList.toggle('hidden',!attentionCount);
    const rows=inquiries.filter(q=>!inquiryFilter.value||q.status===inquiryFilter.value);
    inquiryList.innerHTML=rows.length?`<table><caption>Prikazano ${rows.length} od ${inquiries.length} učitanih upita${inquiries.length===100?' — dostignut limit API-ja; stariji upiti nisu prikazani':''}.</caption><thead><tr><th scope="col">ID upita</th><th scope="col">Status</th><th scope="col">Primljeno (Beograd)</th><th scope="col">Pokušaji</th></tr></thead><tbody>${rows.map(q=>`<tr${needsCheck(q)?' class="inquiry-needs-check"':''}><td><code>${esc(q.id)}</code></td><td><strong>${labels[q.status]||'Nepoznat status — proverite'}</strong>${needsCheck(q)?'<br>⚠ Proverite u Resend-u':''}</td><td>${esc(dt(q.created_at))}</td><td>${esc(q.attempts)}</td></tr>`).join('')}</tbody></table>`:'<p class="admin-empty">Nema upita za izabrani filter.</p>';
  }
  async function loadInquiries(){
    const request=++inquiryRequest;
    inquiryRefresh.disabled=true;inquiryList.setAttribute('aria-busy','true');
    inquiryError.classList.add('hidden');
    inquiryUpdated.textContent='Učitavanje statusa upita...';
    try{
      const data=await api('/admin/inquiries',{cache:'no-store'});
      if(request!==inquiryRequest||!token)return;
      if(!Array.isArray(data.inquiries))throw new Error('Invalid inquiry response');
      // Explicit allowlist: never retain or render sender fields or message content.
      inquiries=data.inquiries.map(({id,status,created_at,attempts})=>({id,status,created_at,attempts}));
      renderInquiries();
      inquiryUpdated.textContent='Poslednje uspešno osvežavanje: '+dt(Date.now())+'.';
    }catch{
      if(request!==inquiryRequest||!token)return;
      inquiries=[];inquiryList.innerHTML='';inquiryWarning.classList.add('hidden');
      inquiryUpdated.textContent='Statusi upita nisu dostupni.';
      inquiryError.textContent='Pregled upita nije učitan. Proverite vezu i kliknite „Osveži upite“. Isporuka nije potvrđena ovim pregledom.';
      inquiryError.classList.remove('hidden');
    }finally{
      if(request===inquiryRequest){inquiryRefresh.disabled=false;inquiryList.setAttribute('aria-busy','false');}
    }
  }
  async function loadPanel(){await Promise.all([loadOrders(true),loadInquiries(),availability?.load(),probe?.load()])}

  const viewLabels={new:'Nove',prepare:'U pripremi',ready:'Za otpremu',shipped:'Otpremljene / predate',unpaid:'Otpremljene koje čekaju naplatu',settled:'Isporučene i naplaćene',exceptions:'Povrati / obustave'};
  const queueLabels={new:'Nove',prepare:'Za pripremu',export:'Spremne za izvoz kuriru',unpaid:'Neuplaćene otkupnine'};
  const advancedSelectors=['[data-admin-filter]','[data-source-filter]','[data-ops-filter]','[data-date-from]','[data-date-to]'];
  const selectedText=el=>el?.selectedOptions?.[0]?.textContent||'';
  function clearFilters({keepQuery=false}={}){
    orderView='';attention='';pageOffset=0;
    for(const selector of advancedSelectors)document.querySelector(selector).value='';
    if(!keepQuery)search.value='';
    document.querySelector('[data-order-advanced]').open=false;
  }
  function renderFilterState(){
    const labels=[];
    if(orderView)labels.push(viewLabels[orderView]);
    if(attention)labels.push(queueLabels[attention]);
    if(search.value.trim())labels.push('Pretraga: '+search.value.trim());
    for(const selector of advancedSelectors){const el=document.querySelector(selector);if(el.value)labels.push(el.tagName==='SELECT'?selectedText(el):(selector.includes('from')?'Od ':'Do ')+el.value);}
    document.querySelector('[data-active-filters]').textContent='Prikaz: '+(labels.length?labels.join(' · '):'sve porudžbine');
    document.querySelector('[data-clear-filters]').hidden=!labels.length;
    for(const btn of document.querySelectorAll('[data-order-view]'))btn.setAttribute('aria-pressed',String(btn.dataset.orderView===orderView&&!attention));
    for(const btn of document.querySelectorAll('[data-attention]')){const active=Boolean(attention)&&btn.dataset.attention===attention;btn.classList.toggle('btn-primary',active);btn.classList.toggle('btn-secondary',!active);}
  }
  function allowDiscard(){
    if(detail.classList.contains('admin-busy'))return false;
    return !dirtyOrder||window.confirm('Nesačuvane izmene neće biti sačuvane. Želite li da nastavite?');
  }
  function resetDetail(){
    ++detailRequest;selectedId='';dirtyOrder=false;detail.innerHTML='<div class="admin-empty admin-empty-large">Izaberite porudžbinu sa leve strane.</div>';
  }
  async function loadOrders(selectFirst=false,{resetSelection=false}={}){
    const request=++listRequest, params=new URLSearchParams();
    if(filter.value)params.set('status',filter.value);
    if(orderView)params.set('view',orderView);
    const sourceFilter=document.querySelector('[data-source-filter]');if(sourceFilter?.value)params.set('source',sourceFilter.value);
    const ops=document.querySelector('[data-ops-filter]').value;if(ops)params.set('ops',ops);
    if(search.value.trim())params.set('q',search.value.trim());
    params.set('limit',String(pageSize));if(pageOffset)params.set('offset',String(pageOffset));
    if(attention)params.set('attention',attention);
    for(const key of ['from','to']) {const v=document.querySelector('[data-date-'+key+']').value;if(v)params.set(key,v);}
    renderFilterState();list.innerHTML='<div class="admin-empty">Učitavanje...</div>';
    document.querySelector('[data-export]').disabled=true;
    document.querySelector('[data-order-pagination]').hidden=true;
    const marketingSummary=document.querySelector('[data-marketing-summary]');if(marketingSummary)marketingSummary.textContent='Učitavanje…';
    const campaignCalculator=document.querySelector('[data-campaign-calculator]');if(campaignCalculator)campaignCalculator.textContent='Učitavanje…';
    try{
      const data=await api('/admin/orders?'+params.toString());
      if(request!==listRequest||!token)return;
      // Avoid silently displaying unfiltered results if the Worker and web versions differ.
      if((orderView||ops||pageOffset)&&data.listingVersion!==2)throw new Error('Nova pretraga zahteva usklađenu verziju API-ja. Uklonite filtere i osvežite panel.');
      orders=data.orders||[];hasMore=Boolean(data.hasMore);
      count.textContent=String(orders.length);
      const pager=document.querySelector('[data-order-pagination]');
      pager.hidden=!(pageOffset||hasMore);
      document.querySelector('[data-page-prev]').disabled=pageOffset===0;
      document.querySelector('[data-page-next]').disabled=!hasMore;
      document.querySelector('[data-page-label]').textContent='Strana '+(Math.floor(pageOffset/pageSize)+1);
      document.querySelector('[data-export]').disabled=false;
      const active=orders.filter(o=>!['rejected','cancelled'].includes(o.status));
      document.querySelector('[data-sales-summary]').textContent='Na prikazanoj strani: '+orders.length+' · Aktivne: '+active.length+' · Vrednost robe: '+money(active.reduce((n,o)=>n+o.goodsTotal,0))+' · Naplaćeno (sa dostavom): '+money(orders.filter(o=>o.operations.paymentStatus==='paid').reduce((n,o)=>n+o.total,0))+(hasMore?' · Postoje dodatne strane.':'');
      // Keep the selected order open after its status changes and it leaves a work queue.
      if(resetSelection&&selectedId&&!orders.some(o=>o.id===selectedId)&&!dirtyOrder&&!detail.classList.contains('admin-busy'))resetDetail();
      const from=params.get('from'),to=params.get('to');
      const complete=Boolean(from&&to&&from<=to&&data.listingVersion===2&&!hasMore&&pageOffset===0&&!['status','view','source','ops','q','attention'].some(k=>params.has(k)));
      renderList();renderMarketingSummary({from,to,complete});
      if(selectFirst&&orders[0]&&!dirtyOrder&&!detail.classList.contains('admin-busy'))await openOrder(orders[0].id);
      try{await loadOperationsOverview();}catch(err){if(request===listRequest)document.querySelector('[data-attention-cards]').textContent='Radne liste nisu učitane. Osvežite pregled.';}
    }catch(err){if(token&&request===listRequest){orders=[];hasMore=false;count.textContent='0';list.innerHTML=`<div class="admin-empty">${esc(err.message)}</div>`;if(marketingSummary)marketingSummary.textContent='Pregled nije dostupan.';if(campaignCalculator)campaignCalculator.textContent='Obračun nije dostupan.';}}
  }
  function fulfillmentLabel(o){
    if(['rejected','cancelled'].includes(o.status))return statusLabel(o.status);
    const f=o.operations?.fulfillment,local=o.courier==='Lična dostava'||Boolean(o.operations?.localDelivery)||LOCAL_BANK_PAYMENTS.includes(o.payment);
    if(o.status==='new')return 'Nova';
    if(o.status==='confirmed'&&local&&(o.operations?.localDelivery?.scheduledAt||o.operations?.localDelivery?.notifiedAt))return 'Termin dogovoren';
    if(o.status==='confirmed')return f==='ready'?'Spremna za otpremu':'U pripremi';
    return f==='shipped'||!f?'Otpremljena':opsLabels[f]||statusLabel(o.status);
  }
  function renderList(){
    const outside=detail.querySelector('[data-order-outside]');if(outside)outside.hidden=orders.some(o=>o.id===selectedId);
    if(!orders.length){list.innerHTML='<div class="admin-empty">Nema porudžbina za izabrani prikaz.</div>';return}
    list.innerHTML=orders.map(o=>`<button type="button" class="admin-order-card ${o.id===selectedId?'active':''}" data-order-id="${esc(o.id)}" aria-pressed="${o.id===selectedId}">
      <div class="admin-order-top"><span class="admin-order-id">${esc(o.id)}</span><span class="status-chip status-${esc(o.status)}">${esc(fulfillmentLabel(o))}</span></div>
      <div class="admin-order-name">${esc(o.customer.firstName)} ${esc(o.customer.lastName)}</div>
      <div class="order-card-status"><span class="payment-pill payment-${esc(o.operations?.paymentStatus||'unpaid')}">${esc(opsLabels[o.operations?.paymentStatus]||'Nenaplaćena')}</span>${o.trackingNumber&&o.courier!=='Lična dostava'?`<span class="muted">${esc(o.courier||'Kurir')} · ${esc(o.trackingNumber)}</span>`:''}</div>
      <div class="muted" data-attribution-source>${esc(attributionLabel(o))}</div>
      <div class="admin-order-meta"><span>${esc(dt(o.createdAt))}</span><strong>${esc(money(o.total))}</strong></div>
    </button>`).join('');
    list.querySelectorAll('[data-order-id]').forEach(btn=>btn.addEventListener('click',()=>{if(allowDiscard())openOrder(btn.dataset.orderId,{focus:true});}));
  }

  async function openOrder(id,{focus=false}={}){
    if(detail.classList.contains('admin-busy'))return;
    const request=++detailRequest;selectedId=id;dirtyOrder=false;renderList();detail.innerHTML='<div class="admin-empty admin-empty-large">Učitavanje porudžbine...</div>';
    try{
      const data=await api('/admin/orders/'+encodeURIComponent(id));
      if(token&&selectedId===id&&request===detailRequest){renderDetail(data.order);if(focus){detail.querySelector('h2')?.focus({preventScroll:true});detail.scrollIntoView({block:'start',behavior:'auto'});}return data.order;}
    }catch(err){
      if(selectedId===id&&request===detailRequest)detail.innerHTML=`<div class="admin-empty admin-empty-large">${esc(err.message)}</div>`;
    }
  }

  function workflowState(o,local){
    const f=o.fiscalControl||{}, v=o.operations||{}, terminal=['rejected','cancelled'].includes(o.status),
      shipped=o.status==='shipped', confirmed=o.status==='confirmed'||shipped,
      scheduled=Boolean(v.localDelivery?.scheduledAt||v.localDelivery?.notifiedAt),
      prepared=shipped||(confirmed&&(local?scheduled:v.fulfillment==='ready')),
      fiscalReady=Boolean(f.ready), fiscalRequired=Boolean(f.required),
      deliveryDone=shipped&&v.fulfillment==='delivered', paid=v.paymentStatus==='paid',
      exception=['returned','failed'].includes(v.fulfillment)||v.paymentStatus==='refunded'||Boolean(f.refund),
      finalDone=deliveryDone&&paid&&(!fiscalRequired||fiscalReady)&&!(o.notifications||[]).length&&!exception;
    const current=terminal||finalDone?null:!confirmed?1:shipped?5:!prepared?2:fiscalRequired&&!fiscalReady?3:4;
    return {current,terminal,exception,done:[confirmed,prepared,fiscalReady,shipped,finalDone],fiscalRequired,finalDone,
      titles:['Provera i potvrda',local?'Priprema i termin':'Priprema robe','Fiskalni račun',local?'Predaja kupcu':'Predaja kuriru','Isporuka i naplata'],
      short:['Potvrda','Priprema','Račun','Predaja','Naplata'],
      messages:[
        terminal?'Porudžbina je obustavljena. Istorija je sačuvana.':confirmed?'Potvrda je sačuvana.':'Proverite kupca, artikle, način isporuke i iznos. Zatim potvrdite porudžbinu.',
        local?'Pripremite robu i potvrdite dogovoreni datum, vreme i mesto. Kupac dobija email.':'Pripremite robu, odštampajte potrebne dokumente i označite je spremnom za otpremu.',
        fiscalRequired?'U Minimax-u izdajte račun pri otpremi. Preuzmite originalni PDF, proverite podatke i evidentirajte slanje kupcu.':'Za ovu evidenciju nije obavezna nova kontrola fiskalnog PDF-a. Postojeći dokumenti ostaju sačuvani.',
        local?'Proverite stvarni priliv na račun firme i potvrdite ličnu predaju kupcu.':'Upišite broj sa adresnice kurirske službe i potvrdite stvarnu predaju paketa.',
        exception?'Potrebna je kontrola povrata, neuspešne isporuke ili refundacije.':'Evidentirajte stvarnu isporuku i stvarno primljenu naplatu. Preuzmite originalni račun za OneDrive arhivu po potrebi.'
      ]};
  }
  function stepStatus(state,n){
    if(state.terminal)return ['stopped','Obustavljeno'];
    if(state.done[n-1])return ['complete','Završeno'];
    if(state.current===n)return ['current',state.exception&&n===5?'Potrebna provera':'Sada na redu'];
    if(n===3&&!state.fiscalRequired)return ['optional','Stari tok'];
    if(state.current===null||n<state.current)return ['review','Za pregled'];
    return ['pending','Zaključano'];
  }
  function stepAccessible(state,n){return state.current===null||n<=state.current;}
  function workflowNavigation(state){
    return `<nav class="order-workflow-nav" aria-label="Koraci obrade porudžbine" data-workflow-nav>
      <div class="workflow-nav-head"><div><h3>Obrada porudžbine</h3><p role="status" data-workflow-current>${state.terminal?'Obrada obustavljena':state.finalDone?'Završne kontrole evidentirane':'Korak '+state.current+' od 5 · '+esc(state.titles[state.current-1])}</p></div></div>
      <ol>${state.titles.map((title,i)=>{const n=i+1,[cls,label]=stepStatus(state,n);return `<li><button type="button" data-workflow-go="${n}" class="workflow-nav-item workflow-${cls}" aria-label="Korak ${n}: ${esc(title)} — ${esc(label)}" ${state.current===n?'aria-current="step"':''} ${stepAccessible(state,n)?'':'disabled'}><span class="workflow-num">${cls==='complete'?'✓':n}</span><span class="workflow-title"><strong>${esc(state.short[i])}</strong><small>${esc(label)}</small></span></button></li>`}).join('')}</ol></nav>`;
  }
  function workflowSection(state,n,body){
    const [cls,label]=stepStatus(state,n),current=state.current||5;
    return `<section class="order-workflow-step workflow-section-${cls}" data-workflow-step="${n}" aria-labelledby="workflow-heading-${n}" ${current===n?'':'hidden'}>
      <div class="workflow-step-head"><h3 tabindex="-1" id="workflow-heading-${n}">Korak ${n} · ${esc(state.titles[n-1])}</h3><span class="workflow-status">${esc(label)}</span></div>
      <p class="workflow-instruction">${esc(state.messages[n-1])}</p>${body||'<p class="muted">Nema dodatnih radnji u ovom koraku.</p>'}
      <div class="workflow-step-footer">${n!==current?`<button type="button" class="btn btn-primary" data-workflow-go="${current}">Vrati se na ${state.current?'trenutni korak '+current:'završni pregled'}</button>`:''}</div>
    </section>`;
  }
  function bindWorkflow(state){
    const nav=detail.querySelector('[data-workflow-nav]');if(!nav)return;
    let selected=state.current||5;
    const update=()=>{
      for(const panel of detail.querySelectorAll('[data-workflow-step]'))panel.hidden=Number(panel.dataset.workflowStep)!==selected;
      for(const btn of nav.querySelectorAll('[data-workflow-go]')){btn.classList.toggle('workflow-selected',Number(btn.dataset.workflowGo)===selected);btn.setAttribute('aria-pressed',String(Number(btn.dataset.workflowGo)===selected));}
    };
    detail.querySelectorAll('[data-workflow-go]').forEach(btn=>btn.addEventListener('click',()=>{
      const target=Number(btn.dataset.workflowGo);if(!stepAccessible(state,target))return;
      selected=target;update();
      const panel=detail.querySelector('[data-workflow-step="'+selected+'"]'),heading=panel.querySelector('h3');
      heading.focus({preventScroll:true});panel.scrollIntoView({block:'nearest',behavior:'auto'});
    }));
    update();
  }
  function receiptCopyCheck(o){
    if(o.printedReceiptCopy!==true)return '';
    return '<label class="checkbox wide notice"><input type="checkbox" required><span><strong>Kupac traži štampanu kopiju fiskalnog računa.</strong> Potvrđujem da je kopija priložena uz robu.</span></label>';
  }
  function renderDetail(o){
    if(!token||selectedId!==o.id)return;
    const previousStep=detail.querySelector('[data-workflow-step]:not([hidden])')?.dataset.workflowStep;
    dirtyOrder=false;
    const items=(o.items||[]).map(i=>`<div class="admin-item"><div><strong>${esc(i.name)}</strong><div class="muted">SKU ${esc(i.sku)}${i.detail?' · '+esc(i.detail):''}</div></div><div>${esc(i.qty)}</div><div>${esc(money(i.lineTotal))}</div></div>`).join('');
    const securityEvent=[...(o.events||[])].reverse().find(e=>e.event_type==='security_flag');
    const securityWarning=securityEvent?`<div class="admin-security-warning"><strong>⚠ Proverite porudžbinu pre potvrde</strong><span>${esc(securityEvent.note||'Automatska kontrola je označila porudžbinu za dodatnu proveru.')}</span></div>`:'';
    const events=(o.events||[]).map(e=>`<div class="admin-event ${e.event_type==='security_flag'?'admin-event-security':''}"><strong>${esc(eventTitle(e.event_type))}</strong>${e.note?`<div>${esc(eventNote(e))}</div>`:''}<time>${esc(dt(e.created_at))}</time></div>`).join('')||'<div class="muted">Nema događaja.</div>';
    const address=`${o.delivery.address||'Nedostaje ulica i broj'}, ${o.delivery.postalCode} ${o.delivery.city}`;
    const missingAddress=!String(o.delivery.address||'').trim();
    let actions='',localPreparation='';
    const pickupApproved=(o.events||[]).some(e=>e.event_type==='local_pickup_approved');
    const pickupEligible=o.status==='new'&&['Dostava na adresu','Paketomat'].includes(o.delivery.method)&&o.shipping>0&&o.operations.paymentStatus==='unpaid'&&!o.fiscalControl?.sale;
    const localDeliveryEligible=pickupEligible&&o.delivery.method==='Dostava na adresu'&&String(o.delivery.city||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()==='novi sad'&&o.shipping>0;
    const localApproved=pickupApproved||(o.events||[]).some(e=>e.event_type==='local_delivery_approved');
    const canCompleteAddress=missingAddress&&!localApproved&&o.delivery.method==='Paketomat'&&['new','confirmed'].includes(o.status)&&['pending','ready'].includes(o.operations.fulfillment);
    const courierPrintEligible=!missingAddress&&o.status==='confirmed'&&!localApproved&&o.courier!=='Lična dostava'&&o.payment==='Pouzećem'&&['Dostava na adresu','Paketomat'].includes(o.delivery.method)&&['unpaid','paid'].includes(o.operations.paymentStatus)&&!['returned','failed','delivered','shipped'].includes(o.operations.fulfillment);
    const ipsAtHandover=o.payment===LOCAL_IPS_AT_HANDOVER;
    const ipsPayment=LOCAL_IPS_PAYMENTS.includes(o.payment);
    const bankPayment=o.payment===LOCAL_BANK_PAYMENT;
    const schedule=o.operations?.localDelivery;
    const canResendIps=o.status==='confirmed'&&localApproved&&ipsPayment&&o.operations.paymentStatus==='unpaid'&&!o.fiscalControl?.refund&&
      !['returned','failed','delivered','shipped'].includes(o.operations.fulfillment)&&!schedule?.deliveredAt&&Number(o.total)>0&&Boolean(o.customer.email)&&
      (!ipsAtHandover||Boolean(schedule?.date&&schedule?.timeWindow&&schedule?.location&&(schedule.scheduledAt||schedule.notifiedAt)));
    const recentIpsResend=(o.events||[]).some(e=>e.event_type==='ips_qr_resend_requested'&&Date.parse(e.created_at)>Date.now()-120000);
    const ipsResendBlocked=Boolean((o.notifications||[]).length||recentIpsResend);
    const supportedPayment=LOCAL_BANK_PAYMENTS.includes(o.payment);
    const canChangeLocalPayment=o.operations.paymentStatus==='unpaid'&&(pickupApproved||o.advancePaymentsDisabled?o.status==='new'&&!ipsAtHandover:(o.status==='new'||!ipsAtHandover));
    const paymentVerified=hasVerifiedBankPayment(o.operations);
    const localPaymentPanel=localApproved?`<div class="notice"><b>${pickupApproved?'Lično preuzimanje u Novom Sadu je odobreno.':'Besplatna lična dostava je odobrena.'}</b> ${pickupApproved||o.advancePaymentsDisabled?'Za nove porudžbine plaćanje je IPS-om pri preuzimanju.':'Plaćanje je na račun firme, IPS QR kodom ili bankarskim transferom.'} ${!supportedPayment?'<br>Ranije izabrani način plaćanja ostaje u istoriji. Izaberite uplatu na račun pre nastavka.':''}</div>
      ${canChangeLocalPayment?`<div class="admin-action-row admin-action-row-secondary">
        ${o.status==='new'?`<button class="btn ${ipsAtHandover?'btn-primary':'btn-secondary'}" type="button" data-local-payment="ips_at_handover" ${ipsAtHandover?'disabled':''}>IPS pri preuzimanju${ipsAtHandover?' ✓':''}</button>`:''}
        ${pickupApproved||o.advancePaymentsDisabled?'':`<button class="btn ${ipsPayment&&!ipsAtHandover?'btn-primary':'btn-secondary'}" type="button" data-local-payment="ips" ${ipsPayment&&!ipsAtHandover?'disabled':''}>Uplata na račun · NBS IPS QR${ipsPayment&&!ipsAtHandover?' ✓':''}</button>
        ${pickupApproved?'':`<button class="btn ${bankPayment?'btn-primary':'btn-secondary'}" type="button" data-local-payment="bank_transfer" ${bankPayment?'disabled':''}>Uplata na račun${bankPayment?' ✓':''}</button>`}`}
      </div>`:''}
      ${ipsAtHandover?'<div class="notice"><b>Fiskalizacija u Minimax-u:</b> Ako do otpreme nema uplate, izdajte jedan račun „Promet – prodaja“ pri otpremi, sa načinom plaćanja „Prenos na račun“. Ako uplata stigne pre otpreme, obradite avans u Minimax-u.</div>':''}
      ${supportedPayment?bankTransferPanel(o):''}
      ${ipsPayment?`<div class="admin-box" style="margin-top:14px"><h3>IPS QR za kupca</h3><p>${ipsAtHandover?'Pokažite QR kod kupcu pri preuzimanju i proverite priliv na računu firme pre predaje robe.':'Ako je servis dostupan, kupac dobija PNG sliku uz potvrdu. Instrukcije za uplatu na račun dostupne su i bez QR koda.'}</p><div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap"><img data-ips-qr alt="NBS IPS QR za porudžbinu ${esc(o.id)}" style="width:220px;max-width:100%;background:#fff;border:1px solid #ddd;border-radius:10px;padding:8px"><button class="btn btn-secondary" type="button" data-download-ips>Preuzmi IPS QR</button>${canResendIps?`<button class="btn btn-secondary" type="button" data-resend-ips ${ipsResendBlocked?'disabled':''}>Ponovo pošalji IPS QR kupcu</button>`:''}</div>${canResendIps?`<p>${(o.notifications||[]).length?'Prethodno obaveštenje još čeka slanje.':recentIpsResend?'Slanje je nedavno pokrenuto. Osvežite porudžbinu nakon dva minuta za novi pokušaj.':'Šalje samo QR i instrukcije za plaćanje na email kupca; ne menja termin, status ili račun.'}</p>`:''}</div>`:''}`:'';
    if(o.status==='new')actions=`<div class="admin-actions"><h3>Odluka o porudžbini</h3><p>Proverite podatke i raspoloživost robe. Potvrdom kupac automatski dobija email sa konačnim iznosom.</p>${localDeliveryEligible?`<div class="notice"><b>Adresa je u Novom Sadu.</b> Ako je adresa u užem centru i dostavljate lično, prvo odobrite besplatnu lokalnu dostavu. Ukupan iznos biće umanjen za ${esc(money(o.shipping))}.</div><div class="admin-action-row admin-action-row-secondary"><button class="btn btn-secondary" type="button" data-local-delivery>Odobri besplatnu lokalnu dostavu</button></div>`:''}${pickupEligible?`<div class="notice">Ako ste sa kupcem dogovorili lično preuzimanje u Novom Sadu, uklonite trošak kurira (${esc(money(o.shipping))}). Adresa kupca ostaje nepromenjena.</div><div class="admin-action-row admin-action-row-secondary"><button class="btn btn-secondary" type="button" data-local-pickup>Odobri lično preuzimanje u Novom Sadu</button></div>`:''}${localPaymentPanel}<div class="admin-action-row"><button class="btn btn-primary" type="button" data-confirm ${localApproved&&!supportedPayment?'disabled':''}>Potvrdi porudžbinu</button><button class="btn btn-danger" type="button" data-reject>Odbij porudžbinu</button></div></div>`;
    if(o.status==='confirmed'&&localApproved){const s=o.operations?.localDelivery||{};localPreparation=`<div class="admin-actions">${supportedPayment?`<h3>${pickupApproved?'Dogovor ličnog preuzimanja u Novom Sadu':'Dogovor lične isporuke'}</h3><p>Posle telefonskog/Viber dogovora unesite termin i mesto. Potvrda dogovora šalje se kupcu emailom.</p><form class="admin-ship-form" data-local-schedule-form>
      <div class="field"><label>Datum *</label><input name="date" type="date" value="${esc(s.date||'')}" required></div>
      <div class="field"><label>Vreme ili vremenski okvir *</label><input name="timeWindow" maxlength="80" value="${esc(s.timeWindow||'')}" placeholder="npr. 17:00–19:00" required></div>
      <div class="field wide"><label>Dogovoreno mesto *</label><textarea name="location" maxlength="300" rows="3" placeholder="${pickupApproved?'Upišite tačno dogovoreno mesto u Novom Sadu':'Tačna adresa ili prepoznatljivo mesto sastanka'}" required>${esc(s.location||(pickupApproved?'':o.delivery.address))}</textarea></div>
      <div class="wide"><button class="btn btn-primary" type="submit">${s.notifiedAt?'Izmeni termin i ponovo obavesti kupca':'Potvrdi termin i obavesti kupca'}</button></div>
    </form>`:'<p>Nastavak isporuke zahteva uplatu na račun. Postojeća naplata se ne pretvara automatski u bankarski transfer.</p>'}${localPaymentPanel}</div>`;
      actions=`<div class="admin-actions">${supportedPayment&&(s.scheduledAt||s.notifiedAt)?`<div class="notice" style="margin-top:16px"><b>Sačuvan dogovor:</b> ${esc(s.date)} · ${esc(s.timeWindow)} · ${esc(s.location)}</div><form class="admin-ship-form" data-local-delivered-form>${receiptCopyCheck(o)}
      <div class="field wide"><label>Fiskalni račun (PDF)</label><input name="receipt" type="file" accept="application/pdf,.pdf"><div class="admin-file-note">PDF do 5 MB. Ako je već povezan u evidenciji, nije potrebno ponovo ga dodavati.</div></div>
      ${paymentVerified?`<div class="notice wide"><b>Uplata je već proverena.</b><div>Datum: ${esc(o.operations.remittanceDate)} · Referenca: ${esc(o.operations.paymentReference)}</div><p>Podaci se ne unose ponovo.</p></div><input type="hidden" name="previouslyVerified" value="yes">`:`<div class="field"><label>Datum uplate na račun *</label><input name="remittanceDate" type="date" value="${esc(o.operations.remittanceDate||'')}" required></div>
      <div class="field"><label>Referenca sa bankarskog izvoda *</label><input name="paymentReference" maxlength="160" value="${esc(o.operations.paymentReference||'')}" required></div>
      <label class="checkbox wide"><input type="checkbox" name="paymentConfirmed" value="yes" required><span>Proverio/la sam račun firme i uplata je evidentirana.</span></label>`}
      <div class="wide"><button class="btn btn-primary" type="submit">Označi kao lično isporučeno</button></div><div class="wide"><button type="button" class="btn btn-secondary" data-workflow-go="2">Prikaži dogovor i IPS instrukcije</button></div>
    </form>`:'<p>Prvo evidentirajte dogovor u koraku 2 i proverite način plaćanja.</p>'}</div>`}
    if(o.status==='confirmed'&&!localApproved)actions=`<div class="admin-actions"><h3>Predaja kuriru</h3><p>${o.fiscalControl?.required?'Fiskalni račun povežite u koraku 3. Ovde evidentirate kurira i predaju; fiskalni PDF se ne šalje ponovo.':'Unesite podatke pošiljke. Fiskalni račun može biti dodat kao PDF i biće poslat kupcu u prilogu.'}</p><form class="admin-ship-form" data-ship-form>${receiptCopyCheck(o)}
      <div class="field"><label>Kurirska služba *</label><input name="courier" list="courier-options" placeholder="Izaberite ili upišite kurira" required><datalist id="courier-options"><option value="BEX"><option value="D Express"><option value="X Express"><option value="Post Express"></datalist></div>
      <div class="field"><label>Broj pošiljke / adresnice *</label><input name="trackingNumber" maxlength="100" required placeholder="Upišite broj sa adresnice"><small>Broj kurirske pošiljke, ne bankarska referenca ili broj porudžbine.</small></div>
      <div class="field wide"><label>Link za praćenje (opciono)</label><input name="trackingUrl" type="url" placeholder="https://..." aria-describedby="tracking-url-hint"><small id="tracking-url-hint" data-tracking-url-hint>Za BEX se javni link dodaje automatski. Za ostale kurire unesite javni link ako ga imate.</small></div>
      <div class="field wide"><label>Fiskalni račun (PDF)</label><input name="receipt" type="file" accept="application/pdf,.pdf"><div class="admin-file-note">PDF do 5 MB. Panel ne generiše fiskalni račun; šalje dokument iz vašeg fiskalnog sistema.</div></div>
      <div class="wide"><button class="btn btn-primary" type="submit">Potvrdi predaju kuriru i obavesti kupca</button></div>
    </form></div>`;
    if(o.status==='shipped')actions=`<div class="admin-actions"><h3>${o.operations?.fulfillment==='delivered'&&o.courier==='Lična dostava'?'Porudžbina je lično isporučena':'Pošiljka je poslata'}</h3><div class="admin-info">
      ${o.courier==='Lična dostava'?`${row('Način','Lična dostava')}${row('Termin',o.operations?.localDelivery?`${o.operations.localDelivery.date} · ${o.operations.localDelivery.timeWindow}`:'—')}${row('Mesto',o.operations?.localDelivery?.location||'—')}${row('Naplata',opsLabels[o.operations?.paymentStatus]||'—')}`:`${row('Kurir',o.courier||'—')}${row('Broj pošiljke',o.trackingNumber||'—')}${o.trackingUrl?rowLink('Praćenje',o.trackingUrl,o.trackingUrl):''}`}${o.receiptFilename&&!o.fiscalControl?.required?`<div class="admin-action-row"><button class="btn btn-secondary" type="button" data-receipt>Preuzmi fiskalni račun</button></div>`:''}
    </div></div>`;
    if(o.status==='rejected')actions=`<div class="admin-actions admin-terminal-action"><h3>Porudžbina je odbijena</h3><p>${esc(lastDecisionNote(o,'rejected')||'Obaveštenje kupcu je evidentirano. Porudžbina ostaje sačuvana u evidenciji.')}</p></div>`;
    if(o.status==='cancelled')actions=`<div class="admin-actions admin-terminal-action"><h3>Porudžbina je otkazana</h3><p>${esc(lastDecisionNote(o,'cancelled')||'Obaveštenje kupcu je evidentirano. Porudžbina ostaje sačuvana u evidenciji.')}</p></div>`;

    const customerSummary=`<div class="admin-detail-grid"><div class="admin-box"><h3>Kupac</h3><div class="admin-info">${row('Ime',o.customer.firstName+' '+o.customer.lastName)}${rowLink('Email','mailto:'+o.customer.email,o.customer.email)}${rowLink('Telefon','tel:'+o.customer.phone.replace(/\s+/g,''),o.customer.phone)}</div></div>
      <div class="admin-box"><h3>Isporuka</h3><div class="admin-info">${row('Način',pickupApproved?'Lično preuzimanje u Novom Sadu':o.delivery.method==='Paketomat'?'Paketomat (naknadni izbor)':o.delivery.method)}${row(pickupApproved?'Izvorna adresa / lokacija kupca':'Adresa',address)}${pickupApproved?row('Mesto preuzimanja',o.operations?.localDelivery?.location||'Dogovoriti u Novom Sadu'):''}${o.printedReceiptCopy==null?'':row('Fiskalni račun',o.printedReceiptCopy?'E-mail i štampana kopija':'E-mail')}${row('Napomena',o.delivery.note||'—')}${row('Plaćanje',o.payment||'Pouzećem')}${row('Izvor porudžbine',attributionLabel(o))}${o.attribution?.campaign?row('Kampanja',o.attribution.campaign):''}</div></div></div>
      <div class="admin-items"><div class="admin-item admin-item-head"><div>Proizvod</div><div>Kol.</div><div>Iznos</div></div>${items}</div>
      <div class="admin-totals"><div class="admin-total-row"><span>Vrednost robe</span><strong>${esc(money(o.goodsTotal))}</strong></div><div class="admin-total-row"><span>Dostava</span><strong>${o.shipping===0?'Besplatna':esc(money(o.shipping))}</strong></div><div class="admin-total-row final"><span>Ukupno</span><span>${esc(money(o.total))}</span></div></div>`;
    const dispatchPanel=`<section class="admin-box">
        <h3>Otpremnica</h3>
        <div class="admin-ship-form">
          <label class="field wide">Mesto otpreme <input type="text" value="${esc(DISPATCH_ORIGIN)}" maxlength="160" data-dispatch-origin></label>
          ${missingAddress&&!localApproved?'<p class="notice wide">Pre pripreme dokumenata dopunite adresu kupca.</p>':''}
          ${courierPrintEligible?`<label class="field">Izmerena masa sa ambalažom (kg) <input type="number" min="0.001" max="999" step="0.001" inputmode="decimal" data-courier-gross placeholder="Izmeriti ili ostaviti prazno"></label>
          <label class="field">Broj paketa <input type="number" min="1" max="99" step="1" value="1" data-courier-parcels></label>`:''}
          <div class="wide admin-action-row"><button class="btn btn-secondary" type="button" data-dispatch-note ${missingAddress&&!localApproved?'disabled':''}>Štampaj otpremnicu</button>${courierPrintEligible?'<button class="btn btn-secondary" type="button" data-courier-handover>Štampaj podatke za kurirsku službu</button>':''}</div>
          ${!missingAddress&&!pickupApproved&&!localApproved&&!['rejected','cancelled'].includes(o.status)?'<div class="wide"><label>Format adresne nalepnice <select data-label-size><option value="100x150">100 × 150 mm</option><option value="80x100">80 × 100 mm</option></select></label> <button class="btn btn-secondary" type="button" data-print-label>Štampaj adresnu nalepnicu</button></div>':''}
          ${courierPrintEligible?'<p class="wide">Podaci za kurira mogu se štampati pre izdavanja računa. Štampa ne menja status porudžbine i ne prijavljuje pošiljku.</p>':''}
        </div>
      </section>`;
    const local=localApproved||o.courier==='Lična dostava',state=workflowState(o,local),terminal=state.terminal;
    const fiscalContent=o.minimax?.enabled?'<section class="admin-box" data-minimax-panel aria-live="polite"><h3>Minimax · probni nacrt</h3><p>Učitavanje pregleda…</p></section>':fiscalPanel(o);
    const archiveNote=o.fiscalControl?.required&&o.receiptFilename?`<div class="notice"><b>Original u arhivi webshopa.</b> Preuzmite ga i po potrebi ručno sačuvajte kopiju u OneDrive folderu.<div class="admin-action-row"><button class="btn btn-secondary" type="button" data-receipt>Preuzmi fiskalni račun</button></div></div>`:'';
    const history=`<details class="admin-history"><summary>Istorija porudžbine (${(o.events||[]).length})</summary><div class="admin-events">${events}</div></details>`;
    const reviewForm=!terminal&&!o.minimax?.enabled?operationsForm(o,'review'):'';
    const review=reviewForm?`<details class="order-secondary-actions" ${o.securityFlagged&&o.operations.riskReview==='pending'?'open':''}><summary>Provera, napomena i dopuna evidencije</summary>${reviewForm}</details>`:'';
    const step1=customerSummary+review+(o.status==='new'&&!o.minimax?.enabled?actions+`<details class="order-secondary-actions"><summary>Otpremnica / priprema dokumenata za pregled</summary>${dispatchPanel}</details>`:'')+(terminal?actions:'');
    const prepareButton=o.status==='confirmed'&&!local?`<div class="order-primary-action">${o.operations.fulfillment==='ready'?'<p><strong>Roba je spremna za otpremu.</strong></p><button type="button" class="btn btn-secondary" data-mark-pending>Vrati u pripremu</button>':'<button type="button" class="btn btn-primary" data-mark-ready>Potvrdi da je roba spremna</button>'}</div>`:'';
    const earlyPayment=o.status==='confirmed'&&!o.minimax?.enabled?`<details class="order-secondary-actions"><summary>Ranija uplata / korekcija naplate</summary><p>Ako je uplata stvarno primljena pre predaje, evidentirajte je ovde. Potvrda termina ili QR kod nisu potvrda uplate.</p>${paymentSummary(o)}<button type="button" class="btn btn-secondary" data-early-payment>${o.operations.paymentStatus==='paid'?'Pregled / korekcija uplate':'Evidentiraj raniju uplatu'}</button></details>`:'';
    const docs=o.status==='new'||terminal?'':local?`<details class="order-secondary-actions"><summary>Otpremnica</summary>${dispatchPanel}</details>`:dispatchPanel;
    const copyReminder=o.status==='confirmed'&&o.printedReceiptCopy===true?'<p class="notice"><strong>Uz robu priložite štampanu kopiju fiskalnog računa.</strong> Račun se šalje i e-mailom.</p>':'';
    const step2=copyReminder+docs+localPreparation+prepareButton+earlyPayment;
    const step4=o.minimax?.enabled||o.status==='new'||terminal?'':o.status==='shipped'?`<div class="admin-box"><h3>Predaja je evidentirana</h3>${handoverSummary(o)}</div>`:actions;
    const closeout=o.status==='shipped'?`${actions}${archiveNote?'<button type="button" class="btn btn-secondary" data-workflow-go="3">Prikaži fiskalni račun i arhivu</button>':''}${paymentSummary(o)}${state.finalDone?`<details class="order-secondary-actions"><summary>Korekcija isporuke ili naplate</summary>${operationsForm(o,'delivery')}${operationsForm(o,'payment')}</details>`:`${operationsForm(o,'delivery')}${operationsForm(o,'payment')}`}`:terminal?operationsForm(o,'locked'):'';
    const step5=closeout;
    detail.innerHTML=`<div class="admin-detail-head"><div><span class="eyebrow">Porudžbina</span><h2 tabindex="-1">${esc(o.id)}</h2><p class="order-head-customer">${esc(o.customer.firstName+' '+o.customer.lastName)} · ${esc(money(o.total))}</p></div><div class="order-head-status">${`<span class="status-chip status-${esc(o.status)}">${esc(fulfillmentLabel(o))}</span>`}<span class="payment-pill payment-${esc(o.operations.paymentStatus)}">${esc(opsLabels[o.operations.paymentStatus]||'—')}</span></div></div>
    <div class="admin-detail-body">
      <p class="notice" data-order-outside ${orders.some(x=>x.id===o.id)?'hidden':''}>Porudžbina više nije u trenutnom prikazu liste. Možete nastaviti njenu obradu.</p>
      <div class="order-overview-strip"><div><span>Isporuka</span><strong>${esc(fulfillmentLabel(o))}</strong></div><div><span>Način plaćanja</span><strong>${esc(o.payment||'Pouzećem')}</strong></div>${o.trackingNumber&&o.courier!=='Lična dostava'?`<div><span>Kurirska pošiljka</span><strong>${esc(o.courier||'Kurir')} · ${esc(o.trackingNumber)}</strong></div>`:''}</div>
      ${securityWarning}
      ${canCompleteAddress?`<div class="notice"><b>Nedostaje adresa kupca.</b><form data-complete-address class="admin-ship-form"><label class="field wide">Ulica i broj *<input name="address" required maxlength="140" placeholder="Adresa koju je kupac potvrdio"></label><label class="checkbox wide"><input name="verified" type="checkbox" required><span>Kupac je potvrdio navedenu adresu.</span></label><button class="btn btn-primary wide" type="submit">Sačuvaj adresu</button></form></div>`:''}
      ${(o.notifications||[]).length?`<div class="notice"><b>Slanje emaila nije potvrđeno.</b><p>Izmena porudžbine je sačuvana. ${(o.notifications||[]).some(n=>n.status==='attention')?'Potrebna je provera email servisa; ne ponavljajte izmenu porudžbine.':'Slanje će se automatski ponoviti.'}</p><button class="btn btn-secondary" type="button" data-email-retry>Proveri i ponovi slanje</button></div>`:''}
      ${o.minimax?.enabled?customerSummary+dispatchPanel+fiscalContent+history:workflowNavigation(state)+workflowSection(state,1,step1)+workflowSection(state,2,step2)+workflowSection(state,3,archiveNote+fiscalContent)+workflowSection(state,4,step4)+workflowSection(state,5,step5)+history}
      ${o.status==='confirmed'&&!o.minimax?.enabled?'<details class="order-secondary-actions"><summary>Ostale radnje</summary><button class="btn btn-danger-outline" type="button" data-cancel>Otkaži porudžbinu</button></details>':''}
    </div>`;

    if(o.minimax?.enabled)loadMinimaxPreview(o);
    else {bindWorkflow(state);if(previousStep&&previousStep!==String(state.current||5))detail.scrollIntoView?.({block:'start',behavior:'auto'});}
    // A read-only refresh; never debit quota during confirmation or handover.
    availability?.load({automatic:true});
    bindMinimaxSalePanel(o);
    if(o.fiscalControl?.required){
      if(o.fiscalControl.sale)for(const button of detail.querySelectorAll('[data-local-payment]'))button.disabled=true;
      for(const input of detail.querySelectorAll('[data-ship-form] [name="receipt"],[data-local-delivered-form] [name="receipt"]'))input.closest('.field').remove();
      for(const button of detail.querySelectorAll('[data-ship-form] button[type="submit"],[data-local-delivered-form] button[type="submit"]'))button.disabled=!o.fiscalControl.ready;
      for(const form of detail.querySelectorAll('[data-fiscal-form]')){const mode=form.elements.deliveryMode;
        if(mode){const update=()=>{const panel=mode.value==='panel';form.querySelector('[data-fiscal-sent-time]').classList.toggle('hidden',panel);form.elements.deliveredAt.required=!panel;form.querySelector('button[type="submit"]').textContent=panel?'Sačuvaj i pošalji fiskalni PDF':'Arhiviraj original i evidentiraj slanje iz Minimax-a';};mode.addEventListener('change',update);update();}
        const reviewToggle=form.querySelector('[data-fiscal-review-toggle]');
        if(reviewToggle){const updateReview=()=>{const fields=form.querySelector('[data-fiscal-review-fields]');fields.disabled=!reviewToggle.checked;fields.classList.toggle('hidden',!reviewToggle.checked);};reviewToggle.addEventListener('change',updateReview);updateReview();}
        bindFiscalImport(form,o);
        form.addEventListener('submit',e=>saveFiscal(e,o));}
    }
    for(const form of detail.querySelectorAll('[data-operations]'))form.addEventListener('submit',e=>submitOperations(e,o));
    detail.querySelector('[data-mark-ready]')?.addEventListener('click',()=>saveOperation(o,{fulfillment:'ready',reason:'Roba je pripremljena za otpremu.'}));
    detail.querySelector('[data-mark-pending]')?.addEventListener('click',()=>{if(confirm('Vratiti porudžbinu u pripremu? Ne menjaju se zalihe ni fiskalni račun.'))saveOperation(o,{fulfillment:'pending',reason:'Porudžbina je vraćena u pripremu.'});});
    detail.querySelector('[data-early-payment]')?.addEventListener('click',()=>openPaymentDialog(o));
    for(const type of ['input','change'])detail.querySelector('.admin-detail-body')?.addEventListener(type,e=>{if(e.target.matches('input:not([type=hidden]),select,textarea'))dirtyOrder=true;});
    detail.querySelector('[data-email-retry]')?.addEventListener('click',async()=>{setBusy(detail,true);try{const data=await api('/admin/orders/'+encodeURIComponent(o.id)+'/email-retry',{method:'POST'});renderDetail(data.order);notify(data.warning||'Obaveštenja su predata email servisu.',data.emailPending?'':'success')}catch(err){notify(err.message)}finally{setBusy(detail,false)}});
    detail.querySelector('[data-complete-address]')?.addEventListener('submit',async e=>{
      e.preventDefault();const form=e.currentTarget;
      const address=form.elements.address.value.trim();
      if(!address||!form.elements.verified.checked)return;
      setBusy(detail,true);
      try{const data=await api('/admin/orders/'+encodeURIComponent(o.id)+'/delivery-address',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({address,confirmedByCustomer:true})});await loadOrders();renderDetail(data.order);notify('Adresa kupca je sačuvana.','success')}catch(err){notify(err.message)}finally{setBusy(detail,false)}
    });
    detail.querySelector('[data-print-label]')?.addEventListener('click',()=>printLabel(o));
    detail.querySelector('[data-dispatch-note]')?.addEventListener('click',event=>printDispatchNote(o,event.currentTarget));
    detail.querySelector('[data-courier-handover]')?.addEventListener('click',event=>printCourierHandover(o,event.currentTarget));
    detail.querySelector('[data-confirm]')?.addEventListener('click',()=>confirmOrder(o.id));
    detail.querySelector('[data-local-delivery]')?.addEventListener('click',()=>approveLocalDelivery(o.id));
    detail.querySelector('[data-local-pickup]')?.addEventListener('click',()=>approveLocalDelivery(o.id,'pickup'));
    detail.querySelectorAll('[data-local-payment]').forEach(btn=>btn.addEventListener('click',()=>setLocalPayment(o.id,btn.dataset.localPayment)));
    if(detail.querySelector('[data-ips-qr]'))loadIpsQr(o.id);
    detail.querySelector('[data-download-ips]')?.addEventListener('click',()=>downloadIpsQr(o.id));
    detail.querySelector('[data-resend-ips]')?.addEventListener('click',()=>resendIpsQr(o));
    detail.querySelector('[data-reject]')?.addEventListener('click',()=>openDecisionDialog('reject',o.id));
    detail.querySelector('[data-cancel]')?.addEventListener('click',()=>openDecisionDialog('cancel',o.id));
    const shipForm=detail.querySelector('[data-ship-form]');
    if(shipForm){
      bindCourierTracking(shipForm);
      shipForm.addEventListener('submit',e=>shipOrder(e,o.id));
    }
    detail.querySelector('[data-local-schedule-form]')?.addEventListener('submit',e=>saveLocalSchedule(e,o.id));
    detail.querySelector('[data-local-delivered-form]')?.addEventListener('submit',e=>finishLocalDelivery(e,o.id));
    detail.querySelectorAll('[data-receipt]').forEach(btn=>btn.addEventListener('click',()=>downloadReceipt(o.id,o.receiptFilename)));
  }

  function minimaxSalePanel(o,draft){
    if(!draft)return '';
    const state=draft.deletionCheckFailed?'Status nacrta nije proveren':({queued:'Čeka prenos',sending:'Prenos u toku',created:'Nacrt je sačuvan. Čeka proveru.',
      verified:'Nacrt je spreman',deleted:'Nacrt obrisan',blocked:'Priprema je zaustavljena pre prenosa',attention:'Proveri postojeći nacrt',skipped:'Ručni unos u Minimax'})[draft.status];
    const pending=['queued','sending','created'].includes(draft.status);
    const available=o.status==='confirmed'&&!o.fiscalControl?.sale;
    const safeManual=['queued','blocked'].includes(draft.status);
    const recoverable=!draft.deletionCheckFailed&&['attention','created'].includes(draft.status);
    const button=(action,title)=>`<button type="button" class="btn btn-secondary" data-sale-draft-action="${action}">${title}</button>`;
    return `<div class="notice" data-sale-draft-status="${esc(draft.status)}">
      <b>${draft.status==='deleted'?esc(state):`Minimax nacrt · ${esc(state)}`}</b><p>Osnov za račun: ${esc(draft.reference)}</p>
      ${draft.link?`<p><a class="admin-link" href="${esc(draft.link)}" target="_blank" rel="noopener noreferrer">Otvori nacrt u Minimax-u</a></p>`:''}
      ${draft.status==='verified'&&available?'<p>Pri otpremi u Minimax-u proveri datum prometa, stavke, iznos i način plaćanja. Klikni Izdaj, pa poveži originalni fiskalni PDF ispod.</p>':''}
      ${o.status==='cancelled'&&(draft.link||recoverable||draft.status==='sending')?'<p>Porudžbina je otkazana. Proveri nacrt pod navedenim osnovom pre bilo kakvog izdavanja.</p>':''}
      ${draft.error?`<p>Oznaka za proveru: ${esc(draft.error)}.</p>`:''}
      ${draft.status==='attention'?'<p>Pronađi osnov za račun u Minimax-u. Nakon neizvesnog ishoda proverava se postojeći nacrt.</p>':''}
      ${draft.connected?`<div class="admin-action-row">${pending||draft.deletionCheckFailed?button('refresh','Osveži status'):''}
        ${available&&draft.status==='blocked'?button('retry','Ponovi pripremu nacrta'):''}
        ${available&&safeManual?button('manual','Pređi na ručni unos'):''}
        ${recoverable&&!draft.link?'<label>ID postojećeg nacrta <input inputmode="numeric" pattern="[0-9]+" data-sale-draft-id></label>':''}
        ${recoverable?button('verify','Proveri postojeći nacrt'):''}</div>`:''}
    </div>`;
  }

  function bindMinimaxSalePanel(o){
    const panel=detail.querySelector('[data-sale-draft-panel]');
    if(!panel)return;
    const path='/admin/orders/'+encodeURIComponent(o.id)+'/minimax-sale-draft';
    const delay=(draft,left)=>{
      if(left>0&&draft?.connected&&['queued','sending','created'].includes(draft.status))setTimeout(()=>{
        if(panel.isConnected&&!panel.classList.contains('admin-busy'))refresh(left-1);
      },3500);
    };
    const refresh=async(left=0,body)=>{
      if(!panel.isConnected)return;
      setBusy(panel,true);
      try{
        const data=await api(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
        if(panel.isConnected){
          panel.innerHTML=minimaxSalePanel(o,data.draft);
          delay(data.draft,left);
        }
      }catch(error){if(panel.isConnected)notify(error.message);}
      finally{setBusy(panel,false);}
    };
    panel.addEventListener('click',event=>{
      const control=event.target.closest('[data-sale-draft-action]');
      if(!control)return;
      const action=control.dataset.saleDraftAction;
      if(action==='refresh'){refresh(3);return;}
      const invoiceId=panel.querySelector('[data-sale-draft-id]')?.value;
      if(action==='verify'&&invoiceId!==undefined&&!/^[1-9]\d*$/.test(invoiceId)){notify('Unesite ID postojećeg nacrta iz Minimax-a.');return;}
      refresh(3,{action,invoiceId});
    });
    delay(o.minimaxSaleDraft,4);
  }

  function fiscalPanel(o){
    const f=o.fiscalControl;if(!f?.required)return '';
    const preciseMoney=v=>new Intl.NumberFormat('sr-RS',{minimumFractionDigits:2,maximumFractionDigits:2}).format(v)+' RSD';
    const labels={accepted:'Email servis je prihvatio PDF',manually_recorded:'Slanje iz Minimax-a je ručno evidentirano',pending:'Email čeka slanje',sending:'Slanje je u toku',attention:'Potrebna je provera email servisa',missing:'Nedostaje potvrda slanja'};
    const checks=kind=>fiscalReviewFields(kind);
    const reviewForm=(doc,kind)=>doc&&!doc.portalReview?`<details><summary>${doc.pdfFilename?'Provera na portalu Poreske uprave (opciono)':'Dopuni arhivu originalnog PDF-a'}</summary><p>Sačuvani račun se ne izdaje, ne prepravlja i ne šalje ponovo. Priložite isti originalni PDF. Proveru na portalu možete evidentirati po želji.</p><form class="admin-ship-form" data-fiscal-form data-review-only="yes" data-kind="${kind}"><input name="pfrNumber" type="hidden" value="${esc(doc.pfrNumber)}"><div class="field wide"><label>Originalni fiskalni PDF *</label><input name="receipt" type="file" accept="application/pdf,.pdf" required></div>${basicFiscalChecks(o)}${checks(kind)}<div class="field wide"><label>Beleška o dokumentu *</label><textarea name="reason" minlength="5" maxlength="500" required></textarea></div><label class="checkbox wide"><input name="confirmed" type="checkbox" value="yes" required><span>Potvrđujem dopunu evidencije postojećeg originala.</span></label><div class="wide"><button class="btn btn-primary" type="submit">Sačuvaj original i izabranu proveru</button></div></form></details>`:'';
    const summary=(doc,title,kind)=>doc?`<h4>${title}</h4><div class="admin-info">${row('PFR broj',doc.pfrNumber)}${row('Iznos',money(doc.amount))}${row('Slanje',labels[doc.deliveryStatus]||'Nepotvrđeno')}${row('Primalac',doc.recipient)}${row('Provera na portalu',doc.portalReview?'Ručno evidentirana':'Nije evidentirana (opciono)')}</div><p>Provera autentičnosti je ručna. Panel ne proverava potpis ni odgovor Poreske uprave. Prihvatanje email servisa nije potvrda prijema u inbox.</p>${reviewForm(doc,kind)}`:'';
    const kind=f.sale?'refund':'sale',canRecord=(o.status==='confirmed'||(o.status==='shipped'&&f.sale))&&!f.refund;
    const form=canRecord&&!f.preparationError?`<form class="admin-ship-form" data-fiscal-form data-kind="${kind}">
       ${kind==='sale'?`<div class="field wide"><div class="admin-action-row">${o.minimaxSaleDraft?.connected&&['queued','sending','created','verified','attention'].includes(o.minimaxSaleDraft.status)?'<button type="button" class="btn btn-secondary" data-fiscal-import>Preuzmi izdati fiskalni PDF iz Minimax-a</button>':''}<button type="button" class="btn btn-secondary" data-fiscal-read>Očitaj priloženi PDF</button><button type="button" class="btn btn-secondary hidden" data-fiscal-preview>Otvori original</button></div><p data-fiscal-import-message role="status" aria-live="polite">Prvo izdajte račun u Minimax-u. Očitavanje ne izdaje, ne arhivira i ne šalje račun.</p></div>`:''}
      <div class="field wide"><label>PFR broj ${kind==='refund'?'pune refundacije':'prodaje'} *</label><input name="pfrNumber" maxlength="40" placeholder="Broj sa izdatog fiskalnog računa" required></div>
      <div class="field"><label>Vreme izdavanja računa (Beograd) *</label><input name="issuedAt" type="datetime-local" step="1" required></div>
      <div class="field"><label>Ukupan iznos računa (RSD) *</label><input name="amount" type="number" step="0.01" min="0.01" value="${esc(o.total.toFixed(2))}" required></div>
      <div class="field wide"><label>Email kupca *</label><input name="recipient" type="email" value="${esc(o.customer.email)}" readonly required></div>
      <div class="field wide"><label>Dostavljanje računa *</label><select name="deliveryMode"><option value="panel">Pošalji originalni PDF iz panela</option><option value="minimax">Već je poslat iz Minimax-a</option></select></div>
      <div class="field wide hidden" data-fiscal-sent-time><label>Stvarno vreme slanja iz Minimax-a (Beograd) *</label><input name="deliveredAt" type="datetime-local" step="1"></div>
      <div class="field wide"><label>Originalni fiskalni PDF *</label><input name="receipt" type="file" accept="application/pdf,.pdf" required><small>Do 5 MB. Original se arhivira i kada je već poslat iz Minimax-a. Bez dodavanja platnog QR-a ili drugih izmena.</small></div>
      ${basicFiscalChecks(o)}
      ${checks(kind)}
      <div class="field wide"><label>Beleška o dokumentu *</label><textarea name="reason" minlength="5" maxlength="500" rows="2" required></textarea></div>
      <label class="checkbox wide"><input name="confirmed" type="checkbox" value="yes" required><span>Proverio/la sam originalni fiskalni dokument, PFR broj, iznos, artikle, vrstu dokumenta, način plaćanja i email konkretnog kupca. Ako je izabran Minimax, proverio/la sam da je račun već poslat toj osobi.</span></label>
      <div class="wide"><button class="btn btn-primary" type="submit">Sačuvaj i pošalji fiskalni PDF</button></div></form>`:'';
    return `<section class="admin-box" data-fiscal-panel><h3>Fiskalni račun</h3><p>Ovde povezujete već izdat račun iz Minimax-a. Panel ne izdaje račun niti automatski proverava njegovu autentičnost. NBS IPS QR služi za uplatu i čuva se odvojeno od fiskalnog dokumenta.</p>${o.minimaxSaleDraft?`<div data-sale-draft-panel>${minimaxSalePanel(o,o.minimaxSaleDraft)}</div>`:''}${summary(f.sale,'Prodaja','sale')}${summary(f.refund,'Puna refundacija','refund')}
      ${f.preparationError?`<p class="notice">${esc(f.preparationError)}</p>`:`<div class="admin-stock-table-wrap" role="region" aria-label="Priprema stavki za Minimax" tabindex="0"><table class="admin-stock-table" data-fiscal-invoice-rows><caption>Priprema za unos u Minimax · sačuvane cene sa PDV-om</caption><thead><tr><th scope="col">Šifra</th><th scope="col">Artikal</th><th scope="col" class="stock-number">Kol.</th><th scope="col" class="stock-number">Cena sa PDV</th><th scope="col" class="stock-number">Iznos</th></tr></thead><tbody>${f.invoiceRows.map(r=>`<tr><th scope="row">${esc(r.sku)}</th><td>${esc(r.name)}</td><td class="stock-number">${esc(r.qty)}</td><td class="stock-number">${esc(preciseMoney(r.price))}</td><td class="stock-number">${esc(preciseMoney(r.value))}</td></tr>`).join('')}</tbody></table></div><p>Ovo je priprema stavki, a ne izdat račun. Poreska podešavanja i način plaćanja proverite u Minimax-u.</p>`}
      <p><strong>${f.ready?'Račun je evidentiran i slanje je potvrđeno za nastavak isporuke.':f.refund?'Evidentirana je refundacija; slanje robe je zaustavljeno.':'Pre predaje robe povežite račun i proverite slanje kupcu.'}</strong></p>
      ${f.sale?form?`<details><summary>Evidentiraj punu refundaciju iz Minimax-a</summary><p>Prvo uradite punu refundaciju u Minimax-u. Ovim se beleži dokument i veza sa originalom; naplata i povrat robe vode se posebno.</p>${form}</details>`:'':form}</section>`;
  }
  function basicFiscalChecks(o){return `<label class="checkbox wide"><input name="originalUnchanged" type="checkbox" value="yes" required><span>Priložen je neizmenjen originalni Minimax PDF, bez dodavanja ili zamene QR koda.</span></label>
      ${LOCAL_BANK_PAYMENTS.includes(o.payment)?`<label class="checkbox wide"><input name="advanceResolved" type="checkbox" value="yes" required><span>${o.payment===LOCAL_IPS_AT_HANDOVER?'Proverio/la sam da uplata nije primljena pre otpreme ili da je eventualni avans obrađen u Minimax-u.':'Proverio/la sam obradu eventualnog avansa i konačnog računa u Minimax-u.'}</span></label>`:''}`;}
  function fiscalReviewFields(kind){return `<label class="checkbox wide"><input type="checkbox" data-fiscal-review-toggle><span>Želim da evidentiram proveru na portalu Poreske uprave (opciono)</span></label><p class="wide">Provera na portalu nije uslov za čuvanje računa ili isporuku.</p>
    <fieldset data-fiscal-review-fields disabled class="field wide hidden" style="min-width:0"><legend>Ručna provera originala na portalu Poreske uprave</legend><p>Otvorite verifikacioni link ili QR iz originalnog Minimax PDF-a. Proverite da je produkcioni račun važeći i da svi podaci odgovaraju ovoj porudžbini. Predračun, Obuka i Kopija nisu zamena.</p>
    <div class="field"><label for="fiscal-url-${kind}">Verifikacioni link iz originalnog PDF-a *</label><input id="fiscal-url-${kind}" name="verificationUrl" type="url" maxlength="4096" placeholder="https://suf.purs.gov.rs/v/?vl=…" required></div>
    <div class="field"><label for="fiscal-tin-${kind}">PIB izdavaoca prikazan na portalu *</label><input id="fiscal-tin-${kind}" name="verifiedTaxId" inputmode="numeric" pattern="115051176" maxlength="9" placeholder="PIB Adriatic Trade" required></div>
    <div class="field"><label for="fiscal-type-${kind}">Vrsta dokumenta prikazana na portalu *</label><select id="fiscal-type-${kind}" name="documentType" required><option value="">Izaberite proverenu vrstu</option><option value="normal-${kind}">${kind==='sale'?'Promet — prodaja':'Promet — refundacija'}</option></select></div>
    ${[['portalChecked','Na zvaničnom produkcionom portalu račun je važeći; PIB, PFR broj, datum i vreme odgovaraju originalu.'],['itemsChecked','Artikli, količine, porez i ukupan iznos na portalu i originalu odgovaraju porudžbini.'],['paymentChecked','Način plaćanja i, za refundaciju, referenca originalnog računa odgovaraju stvarnom poslu.']].map(([name,label])=>`<label class="checkbox"><input name="${name}" type="checkbox" value="yes" required><span>${label}</span></label>`).join('')}</fieldset>`;}
  function bindFiscalImport(form,o){
    const read=form.querySelector('[data-fiscal-read]'),pull=form.querySelector('[data-fiscal-import]');
    if(!read)return;
    const message=form.querySelector('[data-fiscal-import-message]'),preview=form.querySelector('[data-fiscal-preview]'),receipt=form.elements.receipt;
    let importedFile=null;
    const resetChecks=()=>{for(const field of ['confirmed','originalUnchanged','portalChecked','itemsChecked','paymentChecked','advanceResolved'])if(form.elements[field])form.elements[field].checked=false;};
    receipt.addEventListener('change',()=>{
      if(importedFile&&receipt.files[0]!==importedFile){
        form.elements.pfrNumber.value='';form.elements.issuedAt.value='';form.elements.amount.value=o.total.toFixed(2);
        if(/^(Original preuzet iz Minimax-a; PFR podaci očitani iz PDF-a\.|PFR podaci očitani iz priloženog originala\.)$/.test(form.elements.reason.value))form.elements.reason.value='';
        importedFile=null;resetChecks();
        message.textContent='PDF je promenjen. Ponovo očitajte podatke ili unesite ih ručno.';
      }
      preview.classList.toggle('hidden',!receipt.files[0]);
    });
    preview.addEventListener('click',()=>{
      if(!receipt.files[0])return;
      const url=URL.createObjectURL(receipt.files[0]);window.open(url,'_blank','noopener');
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    });
    const run=async fromMinimax=>{
      if(fromMinimax&&(receipt.files[0]||form.elements.pfrNumber.value||form.elements.issuedAt.value)&&!confirm('Zameniti trenutno uneti original i PFR podatke?'))return;
      const file=receipt.files[0];
      if(!fromMinimax&&!file){message.textContent='Prvo priložite originalni fiskalni PDF.';return;}
      setBusy(form,true);message.textContent=fromMinimax?'Preuzimanje već izdatog računa…':'Očitavanje originalnog PDF-a…';
      try{
        const lib=await import('./fiscal-pdf.js?v=2');
        const original=fromMinimax?lib.originalPdfFile((await api('/admin/orders/'+encodeURIComponent(o.id)+'/fiscal-import')).pdf):file;
        const fields=await lib.readFiscalPdf(original,o.total);
        if(!form.isConnected)return;
        if(LOCAL_IPS_PAYMENTS.includes(o.payment))lib.assertFiscalPayment(fields.payment,'nbs-qr');
        if(o.payment==='Pouzećem')lib.assertFiscalPayment(fields.payment,'cod');
        if(fromMinimax){const transfer=new DataTransfer();transfer.items.add(original);receipt.files=transfer.files;if(!receipt.files[0])throw Error('Preuzeti original nije priložen. Priložite ga ručno.');}
        importedFile=receipt.files[0];resetChecks();
        form.elements.pfrNumber.value=fields.pfrNumber;form.elements.issuedAt.value=fields.dateTime;form.elements.amount.value=fields.amount.toFixed(2);
        if(!form.elements.reason.value)form.elements.reason.value=fromMinimax?'Original preuzet iz Minimax-a; PFR podaci očitani iz PDF-a.':'PFR podaci očitani iz priloženog originala.';
        preview.classList.remove('hidden');
        message.textContent='Očitano: '+fields.payment+'. Proverite original, stavke, način plaćanja i email kupca, pa potvrdite slanje. Ništa još nije poslato.';
      }catch(error){
        if(form.isConnected)message.textContent=(typeof error?.message==='string'&&error.message.length<250?error.message+' ':'')+'Automatsko očitavanje nije završeno. Ručni unos i prilaganje ostaju dostupni.';
      }finally{setBusy(form,false);}
    };
    read.addEventListener('click',()=>run(false));pull?.addEventListener('click',()=>run(true));
  }
  function belgradeFiscalIso(value){
    const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
    if(!m)throw Error('Neispravno vreme.');
    const parts=m.slice(1).map(x=>Number(x||0)),[year,month,day,hour,minute,second]=parts;
    const zone=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Belgrade',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    const naive=Date.UTC(year,month-1,day,hour,minute,second);
    const matches=[60,120].map(offset=>new Date(naive-offset*60000)).filter(d=>{
      const fields=Object.fromEntries(zone.formatToParts(d).map(p=>[p.type,p.value]));
      return ['year','month','day','hour','minute','second'].every((key,i)=>Number(fields[key])===parts[i]);
    });
    if(matches.length!==1)throw Error('Neispravno ili nejednoznačno vreme.');
    return matches[0].toISOString();
  }
  async function saveFiscal(e,o){
    e.preventDefault();const form=e.currentTarget,fd=new FormData(form);
    try{for(const key of ['issuedAt','deliveredAt']){const value=fd.get(key);if(value)fd.set(key,belgradeFiscalIso(value));}}catch{notify('Proverite vreme izdavanja i slanja u Beogradu.');return;}
    const file=form.elements.receipt.files[0];if(file&&file.size>5*1024*1024){notify('PDF može imati najviše 5 MB.');return;}
    if(!confirm(form.dataset.reviewOnly?'Sačuvati original i izabranu proveru, bez ponovnog slanja?':'Sačuvati provereni originalni fiskalni dokument i izabrani način dostavljanja kupcu?'))return;
    if(!form.dataset.operationId)form.dataset.operationId=crypto.randomUUID();
    fd.set('operationId',form.dataset.operationId);fd.set('revision',String(o.operationsRevision));fd.set('kind',form.dataset.kind);
    if(form.dataset.kind==='refund')fd.set('originalPfr',o.fiscalControl.sale.pfrNumber);
    setBusy(detail,true);
    try{const data=await api('/admin/orders/'+encodeURIComponent(o.id)+(form.dataset.reviewOnly?'/fiscal-review':'/fiscal'),{method:'POST',body:fd});await loadOrders();renderDetail(data.order);notify(data.warning||'Fiskalni dokument je sačuvan. Proverite prikazani status slanja.',data.emailPending?'':'success');}
    catch(error){notify(error.message);}finally{setBusy(detail,false);}
  }

  function row(label,value){return `<div class="admin-info-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`}
  function rowLink(label,href,value){return `<div class="admin-info-row"><span>${esc(label)}</span><strong><a class="admin-link" href="${esc(href)}">${esc(value)}</a></strong></div>`}
  function eventTitle(v){return ({created:'Kreirana',delivery_address_completed:'Dopunjena adresa kupca',receipt_delivery:'Dostava fiskalnog računa',marketing_attribution:'Izvor porudžbine',confirmed:'Potvrđena',shipped:'Poslata',rejected:'Odbijena',cancelled:'Otkazana',minimax_sale_draft_deleted:'Nacrt obrisan',security_flag:'Bezbednosni signal',courier_export:'Izvezeno za kurira',local_delivery_approved:'Odobrena lokalna dostava',local_pickup_approved:'Odobreno lično preuzimanje u Novom Sadu',local_payment_changed:'Promenjen način plaćanja',local_delivery_scheduled:'Dogovoren termin lične isporuke',ips_qr_resend_requested:'Ponovno slanje IPS QR koda',ips_qr_resend_skipped:'Slanje IPS QR koda obustavljeno',email_sent:'Email prihvaćen za slanje',local_delivery_delivered:'Lično isporučena'}[v]||v)}

  function lastDecisionNote(o,type){
    const ev=[...(o.events||[])].reverse().find(e=>e.event_type===type);
    return ev?.note||'';
  }

  function openDecisionDialog(action,id){
    const isReject=action==='reject';
    const title=isReject?'Odbij porudžbinu':'Otkaži porudžbinu';
    const intro=isReject
      ?'Kupac će dobiti email da porudžbina nije potvrđena. Porudžbina se ne briše iz evidencije.'
      :'Kupac će dobiti email da je već potvrđena porudžbina otkazana pre slanja.';
    const modal=document.createElement('div');
    modal.className='admin-modal';
    modal.innerHTML=`<div class="admin-modal-backdrop" data-close></div><div class="admin-modal-card" role="dialog" aria-modal="true" aria-labelledby="decision-title">
      <div class="admin-modal-head"><div><span class="eyebrow">Promena statusa</span><h3 id="decision-title">${esc(title)}</h3></div><button type="button" class="admin-modal-x" aria-label="Zatvori" data-close>×</button></div>
      <p class="admin-modal-intro">${esc(intro)}</p>
      <form data-decision-form>
        <div class="field"><label for="decision-reason">Razlog *</label><select id="decision-reason" name="reasonCode" required>
          <option value="">Izaberite razlog</option>
          <option value="unavailable">Proizvod trenutno nije dostupan</option>
          <option value="delivery">Isporuka na navedenu adresu/lokaciju nije moguća</option>
          <option value="invalid">Podaci porudžbine nisu potpuni ili ispravni</option>
          <option value="duplicate">Dupla ili test porudžbina</option>
          <option value="customer_request">Na zahtev kupca</option>
          <option value="other">Drugo</option>
        </select></div>
        <div class="field"><label for="decision-note">Napomena</label><textarea id="decision-note" name="note" rows="3" maxlength="500" placeholder="Kratko objašnjenje koje će videti i kupac (opciono, osim za 'Drugo')."></textarea></div>
        <div class="admin-modal-actions"><button type="button" class="btn btn-secondary" data-close>Odustani</button><button type="submit" class="btn btn-danger">${esc(title)}</button></div>
      </form>
    </div>`;
    document.body.appendChild(modal);
    const close=()=>modal.remove();
    modal.querySelectorAll('[data-close]').forEach(x=>x.addEventListener('click',close));
    modal.querySelector('[data-decision-form]').addEventListener('submit',async e=>{
      e.preventDefault();
      const form=e.currentTarget;
      const reasonCode=form.reasonCode.value;
      const note=form.note.value.trim();
      if(!reasonCode){notify('Izaberite razlog.');return}
      if(reasonCode==='other'&&!note){notify("Za opciju 'Drugo' unesite kratku napomenu.");return}
      const submit=form.querySelector('button[type="submit"]');submit.disabled=true;
      try{
        const data=await api('/admin/orders/'+encodeURIComponent(id)+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reasonCode,note})});
        close();notify(data.warning||(isReject?'Porudžbina je odbijena. Obaveštenje je predato email servisu.':'Porudžbina je otkazana. Obaveštenje je predato email servisu.'),data.emailPending?'':'success');
        await loadOrders();
        if(action==='cancel'&&data.order.minimaxSaleDraft?.link)await openOrder(id);
        else renderDetail(data.order);
      }catch(err){notify(err.message);submit.disabled=false}
    });
    setTimeout(()=>modal.querySelector('select')?.focus(),30);
  }

  async function confirmOrder(id){
    if(!confirm('Potvrditi porudžbinu i poslati kupcu email potvrde?'))return;
    setBusy(detail,true);
    try{const data=await api('/admin/orders/'+encodeURIComponent(id)+'/confirm',{method:'POST'});notify(data.warning||'Porudžbina je potvrđena. Obaveštenje je predato email servisu.',data.emailPending?'':'success');await loadOrders();renderDetail(data.order)}catch(err){notify(err.message)}finally{setBusy(detail,false)}
  }

  async function approveLocalDelivery(id,mode='delivery'){
    const pickup=mode==='pickup';
    if(!confirm(pickup?'Potvrđujete da ste sa kupcem dogovorili lično preuzimanje u Novom Sadu? Kurirska dostava će biti uklonjena, plaćanje IPS-om pri preuzimanju, a originalna adresa ostaje nepromenjena.':'Odobriti besplatnu lokalnu dostavu? Dostava će biti 0 RSD, a ukupan iznos porudžbine biće umanjen.'))return;
    setBusy(detail,true);
    try{
      const data=await api('/admin/orders/'+encodeURIComponent(id)+'/local-delivery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode})});
      notify(pickup?'Lično preuzimanje u Novom Sadu je odobreno.':'Besplatna lokalna dostava je odobrena. IPS plaćanje je izabrano kao podrazumevano.','success');
      await loadOrders();renderDetail(data.order);
    }catch(err){notify(err.message)}finally{setBusy(detail,false)}
  }

  async function setLocalPayment(id,method){
    setBusy(detail,true);
    try{
      const data=await api('/admin/orders/'+encodeURIComponent(id)+'/local-payment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method})});
      const message=method==='ips_at_handover'?'Izabrano je IPS plaćanje pri preuzimanju.':
        method==='ips'?'Izabrano je IPS plaćanje na račun.':'Izabrana je uplata na račun.';
      notify(data.warning||message,data.emailPending?'':'success');
      await loadOrders();renderDetail(data.order);
    }catch(err){notify(err.message)}finally{setBusy(detail,false)}
  }

  async function fetchIpsQr(id){
    const res=await fetch(API+'/admin/orders/'+encodeURIComponent(id)+'/ips-qr',{headers:{Authorization:'Bearer '+token},credentials:'omit'});
    if(!res.ok){let d={};try{d=await res.json()}catch{}throw new Error(d.error||'IPS QR nije moguće generisati.')}
    return res.blob();
  }

  async function loadIpsQr(id){
    const img=detail.querySelector('[data-ips-qr]');if(!img)return;
    try{const blob=await fetchIpsQr(id);img.src=URL.createObjectURL(blob)}catch(err){img.replaceWith(document.createTextNode(err.message))}
  }

  async function downloadIpsQr(id){
    try{const blob=await fetchIpsQr(id);const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`IPS-${id}.png`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(err){notify(err.message)}
  }

  async function resendIpsQr(o){
    if(!window.confirm(`Ponovo poslati IPS QR za ${o.id} kupcu na ${o.customer.email}, iznos ${money(o.total)}?\nProverite da uplata nije već primljena. Termin i fiskalni račun neće biti menjani.`))return;
    setBusy(detail,true);
    try{
      const data=await api('/admin/orders/'+encodeURIComponent(o.id)+'/ips-qr-resend',{method:'POST'});
      renderDetail(data.order);
      const skipped=data.order.events?.at(-1)?.event_type==='ips_qr_resend_skipped';
      notify(skipped?'IPS QR nije poslat jer je porudžbina promenjena.':data.emailPending?'IPS QR je sačuvan za slanje; proverite obaveštenja.':'IPS QR email prihvaćen je za slanje.',!skipped&&!data.emailPending?'success':'');
    }catch(err){notify(err.message)}finally{setBusy(detail,false)}
  }

  function bindCourierTracking(form){
    const courier=form.elements.courier,link=form.elements.trackingUrl,hint=form.querySelector('[data-tracking-url-hint]');
    const update=()=>{
      const bex=isBexCourier(courier.value);
      if(bex)link.value=BEX_TRACKING_URL;
      else if(link.readOnly&&link.value===BEX_TRACKING_URL)link.value='';
      link.readOnly=bex;
      hint.textContent=bex
        ?'Automatski javni BEX link. Kupac dobija broj pošiljke i link na kojem ga unosi.'
        :'Za BEX se javni link dodaje automatski. Za ostale kurire unesite javni link ako ga imate.';
    };
    courier.addEventListener('input',update);
    courier.addEventListener('change',update);
    update();
  }

  async function shipOrder(e,id){
    e.preventDefault();
    const form=e.currentTarget;
    const file=form.elements.receipt?.files?.[0];
    if(file&&file.size>5*1024*1024){notify('PDF može imati najviše 5 MB.');return}
    if(!confirm('Označiti porudžbinu kao poslatu i poslati kupcu email?'))return;
    const fd=new FormData(form);
    setBusy(detail,true);
    try{const data=await api('/admin/orders/'+encodeURIComponent(id)+'/ship',{method:'POST',body:fd});notify(data.warning||'Slanje porudžbine je sačuvano. Obaveštenje je predato email servisu.',data.emailPending?'':'success');await loadOrders();renderDetail(data.order)}catch(err){notify(err.message)}finally{setBusy(detail,false)}
  }

  async function saveLocalSchedule(e,id){
    e.preventDefault();
    const form=e.currentTarget;
    const body=Object.fromEntries(new FormData(form));
    if(!confirm('Sačuvati dogovoreni termin i poslati kupcu email?'))return;
    setBusy(detail,true);
    try{
      const data=await api('/admin/orders/'+encodeURIComponent(id)+'/local-schedule',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      notify(data.warning||'Termin je sačuvan. Obaveštenje je predato email servisu.',data.emailPending?'':'success');await loadOrders();renderDetail(data.order);
    }catch(err){notify(err.message)}finally{setBusy(detail,false)}
  }

  async function finishLocalDelivery(e,id){
    e.preventDefault();
    const form=e.currentTarget;
    const file=form.elements.receipt?.files?.[0];
    if(file&&file.size>5*1024*1024){notify('PDF može imati najviše 5 MB.');return}
    if(!form.elements.previouslyVerified&&!form.elements.paymentConfirmed?.checked){notify('Proverite račun firme i potvrdite da je uplata evidentirana.');return}
    if(!confirm('Potvrđujete da je roba predata kupcu i da je naplata evidentirana? Kupac će dobiti završni email.'))return;
    const fd=new FormData(form);fd.delete('previouslyVerified');
    setBusy(detail,true);
    try{
      const data=await api('/admin/orders/'+encodeURIComponent(id)+'/local-delivered',{method:'POST',body:fd});
      notify(data.warning||'Porudžbina je označena kao lično isporučena i naplaćena.',data.emailPending?'':'success');await loadOrders();renderDetail(data.order);
    }catch(err){notify(err.message)}finally{setBusy(detail,false)}
  }

  async function downloadReceipt(id,filename){
    try{
      const res=await fetch(API+'/admin/orders/'+encodeURIComponent(id)+'/receipt',{headers:{Authorization:'Bearer '+token},credentials:'omit'});
      if(!res.ok){let d={};try{d=await res.json()}catch{}throw new Error(d.error||'Račun nije moguće preuzeti.')}
      const blob=await res.blob();const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename||`fiskalni-racun-${id}.pdf`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(err){notify(err.message)}
  }


  function hasVerifiedBankPayment(v={}){return v.paymentStatus==='paid'&&v.paymentMethod==='bank_transfer'&&!!(v.paymentVerifiedAt&&v.remittanceDate&&v.paymentReference)}
  function bankTransferPanel(o){const b=o.bankTransfer;if(!b)return '';return `<div class="admin-box" style="margin-top:14px"><h3>Instrukcije za uplatu na račun</h3><div class="admin-info">${row('Primalac',b.payee)}${row('Račun',b.account)}${row('Iznos',money(b.amount))}${row('Šifra plaćanja',b.paymentCode)}${row('Model',b.model)}${row('Poziv na broj',b.reference)}${row('Svrha',b.purpose)}</div><p>Koristite ove podatke i kada IPS QR nije dostupan. Robu predajemo nakon provere uplate.</p></div>`}
  function cashOnDeliveryAmount(o){return LOCAL_BANK_PAYMENTS.includes(o.payment)||['paid','refunded'].includes(o.operations.paymentStatus)?0:o.total}
  const opsLabels={pending:'Čeka pripremu',ready:'Spremna za slanje',shipped:'Poslata',delivered:'Isporučena',returned:'Vraćena',failed:'Neuspešna isporuka',unpaid:'Nenaplaćena',paid:'Naplaćena',refunded:'Refundirana',approved:'Proverena — prihvatljiva',rejected:'Proverena — odbijena'};
  function eventNote(e){if(e.event_type==='marketing_attribution'){try{const a=JSON.parse(e.note);return attributionLabel({attribution:a})+(a.campaign?' · '+a.campaign:'')}catch{return 'Nepoznat izvor'}}if(e.event_type!=='operations')return e.note;try{const n=JSON.parse(e.note);return n.actor+' · '+n.reason+' · '+n.changes.map(c=>c.key+': '+(opsLabels[c.before]||c.before||'—')+' → '+(opsLabels[c.after]||c.after||'—')).join('; ')}catch{return e.note}}
  async function loadMinimaxPreview(o){
    const panel=detail.querySelector('[data-minimax-panel]');
    if(!panel)return;
    const path='/admin/orders/'+encodeURIComponent(o.id)+'/minimax-draft';
    const amount=n=>Number(n).toLocaleString('sr-RS',{minimumFractionDigits:2,maximumFractionDigits:2})+' RSD';
    try{
      const data=await api(path);
      if(!panel.isConnected||selectedId!==o.id)return;
      panel.classList.remove('admin-busy');
      const states={preview:'Spreman pregled',sending:'Ishod prenosa treba proveriti',attention:'Ishod prenosa treba proveriti',created:'Nacrt je sačuvan; čeka proveru',verified:'Nacrt je pročitan i proveren'};
      panel.innerHTML=`<h3>Minimax · probni nacrt</h3><p><strong>${esc(states[data.status]||'Potrebna provera')}</strong>. Račun se ne izdaje.</p>
        <div style="overflow-x:auto"><table><thead><tr><th>Artikal</th><th>Kol.</th><th>Cena sa PDV</th><th>Iznos</th></tr></thead><tbody>${data.rows.map(r=>`<tr><td>${esc(r.name)}<br><small>${esc(r.sku)} ${esc(r.description)}</small></td><td>${esc(r.qty)}</td><td>${esc(amount(r.price))}</td><td>${esc(amount(r.value))}</td></tr>`).join('')}</tbody></table></div>
        <p><strong>Ukupno: ${esc(amount(data.total))}</strong></p>
        ${data.link?`<p><a href="${esc(data.link)}" target="_blank" rel="noopener noreferrer">Otvori postojeći nacrt ${esc(data.invoiceId)}</a></p>`:''}
        ${data.sourceChanged?'<p>Porudžbina je izmenjena posle prenosa. Potrebna je ručna provera nacrta; novi se neće praviti.</p>':''}
        ${!data.ready?'<p>Pristupni podaci za probnu vezu još nisu podešeni na serveru.</p>':''}
        ${data.lastError?`<p>Oznaka za proveru: ${esc(data.lastError)}. Nemojte ponavljati prenos.</p>`:''}
        ${data.ready&&!data.sourceChanged?(data.status==='preview'?'<button type="button" class="btn btn-primary" data-mm-create>Napravi probni nacrt</button>':`${!data.invoiceId?'<label>ID već postojećeg nacrta <input data-mm-id inputmode="numeric" pattern="[0-9]+"></label>':''}<button type="button" class="btn btn-secondary" data-mm-verify>Proveri postojeći nacrt</button>`):''}`;
      const send=async(action)=>{
        if(action==='create'&&!confirm('Napraviti jedan probni nacrt od '+amount(data.total)+'? Račun se ne izdaje.'))return;
        const invoiceId=panel.querySelector('[data-mm-id]')?.value;
        if(action==='verify'&&!data.invoiceId&&!/^[1-9]\d*$/.test(invoiceId||'')){notify('Unesite ID nacrta koji već postoji u Minimax-u.');return;}
        setBusy(panel,true);
        try{const result=await api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,confirm:true,previewHash:data.previewHash,invoiceId})});notify(result.status==='verified'?'Probni nacrt je proveren. Račun nije izdat.':'Osvežena je evidencija prenosa.','success');}
        catch(error){notify(error.message);}
        finally{if(panel.isConnected&&selectedId===o.id)await loadMinimaxPreview(o);}
      };
      panel.querySelector('[data-mm-create]')?.addEventListener('click',()=>send('create'));
      panel.querySelector('[data-mm-verify]')?.addEventListener('click',()=>send('verify'));
    }catch(error){if(panel.isConnected&&selectedId===o.id){panel.classList.remove('admin-busy');panel.innerHTML='<h3>Minimax · probni nacrt</h3><p>'+esc(error.message)+'</p>';}}
  }

  function handoverSummary(o){
    return o.courier==='Lična dostava'?`<div class="admin-info">${row('Način','Lična dostava')}${row('Termin',o.operations?.localDelivery?.date||'—')}${row('Mesto',o.operations?.localDelivery?.location||'—')}</div>`:`<div class="admin-info">${row('Kurir',o.courier||'—')}${row('Broj pošiljke',o.trackingNumber||'—')}${o.trackingUrl?rowLink('Praćenje',o.trackingUrl,o.trackingUrl):''}</div>`;
  }
  function paymentSummary(o){
    const v=o.operations||{};
    return `<div class="order-payment-summary"><strong>${esc(opsLabels[v.paymentStatus]||'Nenaplaćena')}</strong>${v.remittanceDate||v.paymentReference?`<span>${esc(v.remittanceDate||'—')} · ${esc(v.paymentReference||'—')}</span>`:''}</div>`;
  }
  async function saveOperation(o,body){
    if(!token||selectedId!==o.id||detail.classList.contains('admin-busy'))return false;
    setBusy(detail,true);
    try {
      const data=await api('/admin/orders/'+encodeURIComponent(o.id)+'/operations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,revision:o.operationsRevision})});
      await loadOrders();renderDetail(data.order);notify('Izmene su sačuvane.','success');return true;
    }catch(err){notify(err.message);return false;}finally{setBusy(detail,false);}
  }
  async function submitOperations(e,o){
    e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));
    return saveOperation(o,body);
  }
  function openPaymentDialog(o){
    const modal=document.createElement('div');modal.className='admin-modal';
    modal.innerHTML=`<div class="admin-modal-backdrop" data-close></div><div class="admin-modal-card" role="dialog" aria-modal="true" aria-labelledby="payment-dialog-title"><div class="admin-modal-head"><h3 id="payment-dialog-title">Evidencija stvarne naplate</h3><button type="button" class="admin-modal-x" data-close aria-label="Zatvori">×</button></div>${operationsForm(o,'payment')}<button type="button" class="btn btn-secondary" data-close>Odustani</button></div>`;
    document.body.appendChild(modal);const close=()=>modal.remove();modal.querySelectorAll('[data-close]').forEach(btn=>btn.addEventListener('click',close));
    modal.querySelector('[data-operations]').addEventListener('submit',async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));setBusy(modal,true);try{if(await saveOperation(o,body))close();}finally{setBusy(modal,false);}});
    modal.querySelector('select')?.focus();
  }
  function operationsForm(o,mode){
    const v=o.operations||{},local=(o.events||[]).some(e=>['local_delivery_approved','local_pickup_approved'].includes(e.event_type))||o.courier==='Lična dostava';
    if(['rejected','cancelled'].includes(o.status)){
      return `<div class="admin-box admin-operations-locked"><h3>Operativna evidencija — zaključana</h3><div class="admin-info">
        ${row('Isporuka','Obustavljena')}${row('Evidentirana naplata',opsLabels[v.paymentStatus]||'Nenaplaćena')}${row('Datum uplate',v.remittanceDate||'—')}${row('Referenca naplate / refundacije',v.paymentReference||'—')}${row('Provera porudžbine',opsLabels[v.riskReview]||'—')}${row('Interna beleška',v.internalNote||'—')}${row('Fiskalni sistem',v.fiscalProvider||'—')}${row('Broj fiskalnog računa',v.fiscalNumber||'—')}${row('Referenca izvornog računa / refundacije',v.fiscalReference||'—')}</div></div>`;
    }
    const field=(name,label,type='text')=>`<div class="field"><label>${label}<input name="${name}" type="${type}" value="${esc(v[name]||'')}" maxlength="160"></label></div>`;
    const select=(name,label,values)=>`<div class="field"><label>${label}<select name="${name}">${values.map(x=>`<option value="${x}" ${v[name]===x?'selected':''}>${name==='riskReview'&&x==='pending'?'Čeka proveru':opsLabels[x]||x}</option>`).join('')}</select></label></div>`;
    const form=(title,body,button)=>`<div class="admin-box operation-group"><h3>${title}</h3><form data-operations="${mode}" class="admin-ship-form">${body}<div class="field wide"><label>Razlog izmene *<input name="reason" required maxlength="500"></label></div><div class="wide"><button class="btn btn-primary" type="submit">${button}</button></div></form></div>`;
    if(mode==='review')return form('Provera i interna beleška',select('riskReview','Provera porudžbine',['pending','approved','rejected'])+`<div class="field wide"><label>Interna beleška<textarea name="internalNote" maxlength="2000" rows="3">${esc(v.internalNote||'')}</textarea></label><small>Vidljivo samo administratoru.</small></div>`+(o.fiscalControl?.required?'':`<details class="wide"><summary>Starija evidencija fiskalnog dokumenta</summary>${field('fiscalProvider','Fiskalni sistem')}${field('fiscalNumber','Broj fiskalnog računa')}${field('fiscalReference','Referenca izvornog računa / refundacije')}</details>`),'Sačuvaj proveru');
    if(mode==='delivery'){
      const allowed={pending:['ready'],ready:['pending'],shipped:['delivered','returned','failed'],failed:['delivered','returned'],delivered:['returned'],returned:[]};
      const current=v.fulfillment||'shipped', values=[current,...(allowed[current]||[])];
      if(values.length===1)return `<div class="admin-box"><h3>Isporuka</h3><p>${esc(opsLabels[current]||current)}</p></div>`;
      return form('Status isporuke',select('fulfillment','Stvarni status isporuke',values),'Sačuvaj status isporuke');
    }
    if(mode==='payment')return form('Naplata',select('paymentStatus','Stvarno stanje naplate',['unpaid','paid','refunded'])+field('remittanceDate',local?'Datum uplate na račun':'Datum prenosa novca od kurira','date')+field('paymentReference',local?'Referenca sa bankarskog izvoda / refundacije':'Referenca naplate / refundacije')+(local?'<label class="checkbox wide"><input type="checkbox" name="paymentConfirmed" value="yes"><span>Proverio/la sam račun firme i uplata je evidentirana (za novu ili izmenjenu naplatu).</span></label>':''),'Sačuvaj naplatu');
    return '';
  }
  async function printDispatchNote(order,button){
    const origin=detail.querySelector('[data-dispatch-origin]').value.trim();
    if(!origin){notify('Unesite mesto otpreme.');return;}
    const delivery={
      origin,
      lockerAddress:detail.querySelector('[data-dispatch-locker]')?.value.trim(),
      courier:detail.querySelector('[data-ship-form] [name="courier"]')?.value.trim(),
      trackingNumber:detail.querySelector('[data-ship-form] [name="trackingNumber"]')?.value.trim(),
    };
    const preview=window.open('about:blank','_blank');
    if(preview){
      preview.opener=null;
      preview.document.title='Otpremnica';
      preview.document.body.textContent='Priprema otpremnice…';
    }
    button.disabled=true;
    try{
      const {createDispatchNote}=await import('/assets/js/admin-dispatch-note.js?v=3');
      const pdf=await createDispatchNote(order,delivery);
      if(preview?.closed)return;
      const url=URL.createObjectURL(pdf);
      if(preview){
        preview.location.replace(url);
        const cleanup=setInterval(()=>{
          if(preview.closed){clearInterval(cleanup);URL.revokeObjectURL(url);}
        },30000);
      }else{
        const link=document.createElement('a');
        link.href=url;
        link.download=`Otpremnica-${order.id}.pdf`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),60000);
      }
    }catch(error){
      preview?.close();
      notify(error.message||'Otpremnicu nije moguće pripremiti.');
    }finally{
      button.disabled=false;
    }
  }

  async function printCourierHandover(order,button){
    const gross=detail.querySelector('[data-courier-gross]');
    const parcels=detail.querySelector('[data-courier-parcels]');
    if(!gross.reportValidity()||!parcels.reportValidity())return;
    const options={
      origin:detail.querySelector('[data-dispatch-origin]').value.trim(),
      lockerAddress:detail.querySelector('[data-dispatch-locker]')?.value.trim(),
      grossKg:gross.value,
      parcels:parcels.value,
      courier:detail.querySelector('[data-ship-form] [name="courier"]')?.value.trim(),
      trackingNumber:detail.querySelector('[data-ship-form] [name="trackingNumber"]')?.value.trim(),
    };
    const preview=window.open('about:blank','_blank');
    if(!preview){notify('Dozvolite otvaranje prozora za štampu.');return;}
    preview.opener=null;
    preview.document.title='Podaci za kurirsku službu';
    preview.document.body.textContent='Priprema podataka za kurirsku službu…';
    button.disabled=true;
    try{
      const {courierHandoverHtml}=await import('/assets/js/admin-courier-handover.js?v=2');
      const html=courierHandoverHtml(order,options);
      if(preview.closed)return;
      preview.document.open();
      preview.document.write(html);
      preview.document.close();
      preview.focus();
      preview.print();
    }catch(error){
      preview.close();notify(error.message||'Podatke za kurira nije moguće pripremiti.');
    }finally{button.disabled=false;}
  }

  function printLabel(o){
    if(['rejected','cancelled'].includes(o.status) || o.operations.fulfillment==='returned') {notify('Ova porudžbina nije za isporuku.');return;}
    const w=window.open('','_blank');if(!w){notify('Dozvolite otvaranje prozora za štampu.');return;}
    const size=detail.querySelector('[data-label-size]').value.split('x');
    w.document.write(`<!doctype html><html lang="sr"><head><title>Nalepnica ${esc(o.id)}</title><style>@page{size:${size[0]}mm ${size[1]}mm;margin:5mm}body{font:14px Arial;color:#000;overflow-wrap:anywhere}h2{font-size:20px}p{margin:10px 0}</style></head><body><strong>ADRIATIC TRADE d.o.o.</strong><p>Cvetna 6, 21208 Sremska Kamenica<br>+381 69 444 2121</p><hr><h2>${esc(o.customer.firstName+' '+o.customer.lastName)}</h2><p>${esc(o.delivery.address)}<br>${esc(o.delivery.postalCode+' '+o.delivery.city)}<br>${esc(o.customer.phone)}</p><p>${esc(o.delivery.method)}</p><hr><p>Porudžbina: ${esc(o.id)}<br>${o.trackingNumber?'Pošiljka: '+esc(o.trackingNumber)+'<br>':''}Pouzeće: ${esc(money(cashOnDeliveryAmount(o)))}</p><small>Adresna nalepnica — nije kurirski dokument.</small></body></html>`);
    w.document.close();w.focus();w.print();
  }
  function exportOrders(){
    const header=['Porudžbina','Datum','Status','Isporuka','Naplata','Ime','Prezime','Telefon','Email','Adresa','Poštanski broj','Mesto','Kurir','Pošiljka','Roba RSD','Dostava RSD','Ukupno RSD','Pouzeće RSD','Datum prenosa','Fiskalni račun','Izvor porudžbine','Kampanja','Štampana kopija fiskalnog računa'];
    const cell=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
    const rows=orders.map(o=>[o.id,o.createdAt,statusLabel(o.status),opsLabels[o.operations.fulfillment],opsLabels[o.operations.paymentStatus],o.customer.firstName,o.customer.lastName,o.customer.phone,o.customer.email,o.delivery.address,o.delivery.postalCode,o.delivery.city,o.courier,o.trackingNumber,o.goodsTotal,o.shipping,o.total,cashOnDeliveryAmount(o),o.operations.remittanceDate,o.operations.fiscalNumber,attributionLabel(o),o.attribution?.campaign||'',o.printedReceiptCopy==null?'':o.printedReceiptCopy?'Da':'Ne']);
    const url=URL.createObjectURL(new Blob(['\uFEFF'+[header,...rows].map(row=>row.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='porudzbine.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  document.querySelector('[data-export]').addEventListener('click',exportOrders);
  function reloadFromFilter(){clearTimeout(timer);pageOffset=0;orderView='';attention='';loadOrders(false,{resetSelection:true});}
  for(const selector of advancedSelectors)document.querySelector(selector).addEventListener('change',reloadFromFilter);
  for(const btn of document.querySelectorAll('[data-order-view]'))btn.addEventListener('click',()=>{clearTimeout(timer);clearFilters();orderView=btn.dataset.orderView;loadOrders(false,{resetSelection:true});});
  document.querySelector('[data-clear-filters]').addEventListener('click',()=>{clearTimeout(timer);clearFilters();loadOrders(false,{resetSelection:true});});
  document.querySelector('[data-page-prev]').addEventListener('click',()=>{if(pageOffset){pageOffset=Math.max(0,pageOffset-pageSize);loadOrders(false,{resetSelection:true});}});
  document.querySelector('[data-page-next]').addEventListener('click',()=>{if(hasMore){pageOffset+=pageSize;loadOrders(false,{resetSelection:true});}});
  for(const btn of document.querySelectorAll('[data-workspace-go]'))btn.addEventListener('click',()=>switchWorkspace(btn.dataset.workspaceGo));
  function switchWorkspace(name){
    for(const panel of document.querySelectorAll('[data-workspace]'))panel.hidden=panel.dataset.workspace!==name;
    for(const btn of document.querySelectorAll('[data-workspace-go]')){if(btn.dataset.workspaceGo===name)btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current');}
  }


  async function loadOperationsOverview(){
    const [a,b]=await Promise.all([api('/admin/attention'),api('/admin/courier-exports')]);
    const cards=[['new','Nove',a.counts.newOrders],['prepare','Za pripremu',a.counts.prepare],['export','Spremne za izvoz',a.counts.exportReady],['unpaid','Neuplaćene otkupnine',a.counts.unpaid]];
    document.querySelector('[data-attention-cards]').innerHTML=cards.map(([key,label,n])=>`<button class="btn ${attention===key?'btn-primary':'btn-secondary'}" type="button" data-attention="${key}">${label}: ${n}</button>`).join('')+'<button class="btn btn-secondary" type="button" data-attention="">Sve</button>';
    document.querySelectorAll('[data-attention]').forEach(btn=>btn.addEventListener('click',()=>{clearTimeout(timer);clearFilters();attention=btn.dataset.attention;loadOrders(false,{resetSelection:true});}));
    renderFilterState();
    document.querySelector('[data-export-batches]').innerHTML=(b.batches||[]).map(batch=>`<div class="admin-action-row"><span style="flex:1;min-width:180px;overflow-wrap:anywhere">${esc(dt(batch.created_at))} · ${batch.order_count} porudžbina<br>${esc(batch.id)}</span><button class="btn btn-secondary" type="button" data-batch="${esc(batch.id)}">Ponovo preuzmi</button></div>`).join('')||'<p>Nema prethodnih izvoza.</p>';
    document.querySelectorAll('[data-batch]').forEach(btn=>btn.addEventListener('click',()=>downloadBatch(btn.dataset.batch).catch(err=>notify(err.message))));
  }
  async function downloadBatch(id){
    const res=await fetch(API+'/admin/courier-exports/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+token},credentials:'omit'});
    if(!res.ok)throw new Error('Izvozni paket nije moguće preuzeti.');
    const url=URL.createObjectURL(await res.blob());const a=document.createElement('a');a.href=url;a.download=id+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  document.querySelector('[data-courier-export]').addEventListener('click',async e=>{
    if(!confirm('Kreirati izvozni paket svih spremnih, neizvezenih porudžbina? Status slanja ostaje nepromenjen.'))return;
    const btn=e.currentTarget;btn.disabled=true;
    if(!pendingExport){pendingExport=crypto.randomUUID();sessionStorage.setItem('at_pending_export',pendingExport);}
    try{
      const data=await api('/admin/courier-exports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:pendingExport})});
      pendingExport='';sessionStorage.removeItem('at_pending_export');
      if(data.batch.order_count){await downloadBatch(data.batch.id);notify('Izvozni paket je sačuvan. Ako preuzimanje nije uspelo, koristite „Ponovo preuzmi“.','success');}else notify('Nema spremnih neizvezenih porudžbina.');
      await loadOrders();
    }catch(err){notify(err.message+' Sačuvani paket možete ponovo preuzeti iz istorije.');await loadOperationsOverview().catch(()=>{});}finally{btn.disabled=false;}
  });

  inquiryRefresh.addEventListener('click',()=>loadInquiries());
  inquiryFilter.addEventListener('change',renderInquiries);
  loginForm.addEventListener('submit',async e=>{e.preventDefault();token=tokenInput.value.trim();if(!token)return;sessionStorage.setItem(KEY,token);showApp();await loadPanel()});
  logout.addEventListener('click',()=>{sessionStorage.removeItem(KEY);token='';++listRequest;clearTimeout(timer);resetDetail();clearFilters();orders=[];list.innerHTML='';tokenInput.value='';showLogin()});
  refresh.addEventListener('click',async()=>{if(!allowDiscard())return;const id=selectedId;await loadOrders();if(id&&selectedId===id)await openOrder(id);availability?.load({automatic:true});});
  // Refresh the small admin-only snapshot while the operator is on this page.
  setInterval(()=>{if(token&&document.visibilityState==='visible')availability?.load({automatic:true});},60000);
  search.addEventListener('input',()=>{clearTimeout(timer);clearFilters({keepQuery:true});++listRequest;renderFilterState();document.querySelector('[data-export]').disabled=true;timer=setTimeout(()=>loadOrders(false,{resetSelection:true}),350)});

  if(token){showApp();loadPanel()}else showLogin();
})();
