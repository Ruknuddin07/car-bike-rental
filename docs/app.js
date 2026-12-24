'use strict';
const $ = id => document.getElementById(id);
const html = v => String(v).replace(/[&<>"']/g, x => '&#' + x.charCodeAt(0) + ';');
const rupees = n => '₹' + n.toLocaleString('en-IN');
const fmt = s => new Date(s).toLocaleDateString('en-GB', {day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
const server = document.documentElement.dataset.mode === 'server';
const ledger = 'roadbook.v3.trips';
const modal = $('modal');
const paths = {
  dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  explore:'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0 M8 16l2-6 6-2-2 6z',
  calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2 M7 3v4m10-4v4M3 10h18M8 15h2',
  payments:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M2 10h20M6 15h3',
  pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  heart:'M12 21 3 12C-2 4 8 0 12 7c4-7 14-3 9 5z',
  car:'M3 11l2-6h14l2 6M3 11h18v7H3zM5 18v2m14-2v2M6 14h2m8 0h2',
  bike:'M9 16a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M22 16a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M18.5 16 14 5h-3m4 4H8l-3 7h6l4-7M6 9H3',
  search:'M18 10.5a7.5 7.5 0 1 0-15 0 7.5 7.5 0 1 0 15 0M16 16l5 5',
  filter:'M3 7h6m4 0h8M3 17h10m4 0h4M9 4v6m8 4v6',
  sort:'M7 20V4M3 8l4-4 4 4m6-4v16m-4-4 4 4 4-4',
  right:'M4 12h16m-6-6 6 6-6 6',down:'m6 9 6 6 6-6', close:'M6 6l12 12M18 6 6 18',
  users:'M14 8a4 4 0 1 0-8 0 4 4 0 1 0 8 0M3 21v-2q0-4 7-4t7 4v2m0-16q6 3 0 6m2 4q3 1 3 5',
  fuel:'M3 21h12M5 21V4h9v17M5 11h9m0 2h2q2 0 2 2v2q0 3 3 1V8l-4-4M18 6v4h3',
  gear:'M5 5v14M12 5v14m7-14v7H5M3 4h4m3 0h4m3 0h4M3 20h4m3 0h4',
  check:'M4 12l5 5L20 6', download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  user:'M16 8a4 4 0 1 0-8 0 4 4 0 1 0 8 0M4 21q0-6 8-6t8 6',
  back:'M20 12H4m6-6-6 6 6 6', all:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
};
const ico = (n,s=19) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[n]}"/></svg>`;
const action = (key,label,cls='primary') => `<button class="${cls}" data-action="${key}">${label}</button>`;
const link = (to,label,cls='') => `<a class="${cls}" href="#${to}">${label}</a>`;
const nav = [['explore','Explore','explore'],['dashboard','Dashboard','dashboard'],['bookings','My bookings','calendar'],['payments','Payments','payments']];
const defaults = () => ({q:'',type:'All',sort:'popular',gear:'',seats:0,max:0});
let filters = defaults();
let plan = {city:'Bengaluru', start:Calendar.today(), end:Calendar.add(Calendar.today(),2)};
let state = {user:null, trips:[], busy:[]}, fleet, saved=[], screen, userKey, toastTimer;
const ride = id => fleet.vehicles.find(v => v.id === Number(id));
const trip = id => state.trips.find(t => t.id === id);
const picture = id => `<div class="studio"><div class="vehicle" role="img" aria-label="${html(ride(id).name)}" style="background-position:${((id-1)%3)*50}% ${Math.floor((id-1)/3)*50}%"></div></div>`;
const options = (items,selected) => items.map(([value,label])=>`<option value="${value}" ${String(value)===String(selected)?'selected':''}>${html(label)}</option>`).join('');
const blank = (title,desc,cta=link('explore','Explore vehicles','primary')) => `<section class="blank"><h2>${title}</h2><p>${desc}</p>${cta}</section>`;
const tag = label => `<span class="tag ${label.toLowerCase().replaceAll(' ','-')}">${label}</span>`;
const title = (name,desc,extra='') => `<div class="row pageTitle"><div><h1>${name}</h1><p>${desc}</p></div>${extra}</div>`;
const totalDays = t => Calendar.days(t.start,t.end);
const duration = n => n + (n===1?' day':' days');
const statusText = t => t.paid ? (t.status==='cancelled'?'Refunded':'Paid') : (t.status==='cancelled'||phase(t)==='Expired'?'No charge':'Unpaid');
const active = () => state.trips.filter(t=>['Upcoming','Active','Payment due'].includes(phase(t)));
const storage = key => JSON.parse(localStorage.getItem(key) || '[]');

function readTrips() {
  const entries=storage(ledger);
  return entries.filter(t=>t && /^RB-[A-F0-9]{12}$/.test(t.id) && typeof t.id==='string'
    && Number.isInteger(t.vehicle) && ride(t.vehicle) && Number.isInteger(t.rate) && t.rate>0
    && typeof t.city==='string' && Object.hasOwn(fleet.locations,t.city)
    && [t.start,t.end].every(d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
    && totalDays(t)>=1 && totalDays(t)<=30 && ['UPI','Card',''].includes(t.paid)
    && ['booked','cancelled','returned'].includes(t.status)
    && [t.created,t.charged,t.closed].every(s=>s===null || (typeof s==='string' && /^[0-9TZ:.+-]+$/.test(s))));
}
function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(()=>$('toast').hidden=true,4000);
}
async function json(path,init) {
  const r = await fetch(path,init);
  if (!(r.headers.get('content-type')||'').includes('application/json')) throw Error('Please refresh and try again.');
  const body = await r.json();
  if (!r.ok) throw Error(body.error || 'Please refresh and try again.');
  return body;
}
async function refresh() {
  if (server) state=await json('./state');
  else {
    const trips=readTrips();
    state={trips, busy:busyDays(trips), user:null};
  }
  userKey='roadbook.saved.'+(state.user || 'guest');
  saved=storage(userKey);
}
async function update(cmd) {
  let id;
  if (server) {
    const result=await json('./bookings',{method:'POST',body:new URLSearchParams({...cmd,csrf:state.csrf})});
    id=result.id;
  } else {
    const write=()=>{
      const trips=readTrips();
      id=change(trips,cmd,fleet);
      localStorage.setItem(ledger,JSON.stringify(trips));
    };
    if (navigator.locks) await navigator.locks.request(ledger,write);
    else write();
  }
  await refresh();
  return id;
}
function show(title,contents,wide=false) {
  modal.className=wide?'wide':'';
  modal.innerHTML=`<div class="row"><h2 id="dialog-title">${title}</h2><button class="round" aria-label="Close" data-action="close">${ico('close')}</button></div>
    ${contents}<p id="problem" role="alert"></p>`;
  if (!modal.open) modal.showModal();
  modal.scrollTop=0;
}
function error(message) {
  if (modal.open) $('problem').textContent=message;
  else toast(message);
}
function searchForm() {
  return `<form class="searchbar" id="searchform">
    <label>${ico('pin',24)}<span>Pickup location<select name="city">${options(Object.keys(fleet.locations).map(x=>[x,x]),plan.city)}</select></span></label>
    <label>${ico('calendar',24)}<span>Pickup date<input type="date" name="start" min="${Calendar.today()}" max="${Calendar.add(Calendar.today(),365)}" value="${plan.start}" required></span></label>
    <label>${ico('calendar',24)}<span>Return date<input type="date" name="end" min="${Calendar.add(plan.start,1)}" max="${Calendar.add(plan.start,30)}" value="${plan.end}" required></span></label>
    <button class="primary">${ico('search',21)} Search vehicles</button>
  </form>`;
}
function heart(id) {
  const on=saved.includes(id);
  return `<button class="round favorite" aria-pressed="${on}" aria-label="${on?'Unsave':'Save'} ${html(ride(id).name)}" data-action="save:${id}">${ico('heart',20)}</button>`;
}
function specs(v) {
  return `<div class="specs"><span>${ico('users',16)} ${v.seats} seats</span><span>${ico('gear',16)} ${v.gear}</span><span>${ico('fuel',16)} ${v.fuel}</span></div>`;
}
function card(v) {
  const open=available(state.busy,{...plan,vehicle:v.id});
  return `<article class="card">
    <div class="image"><span class="category">${v.category}</span>${heart(v.id)}
    <button class="photo" aria-label="Details for ${html(v.name)}" data-action="view:${v.id}">${picture(v.id)}</button></div>
    <div class="info"><h3>${html(v.name)}</h3>${specs(v)}
      <div class="row price"><div><strong>${rupees(v.price)}</strong> / day</div>
      ${action('view:'+v.id,open?'View details '+ico('right',16):'Change dates','dark')}</div>
    </div></article>`;
}
function list() {
  let rows = fleet.vehicles.filter(v=>(screen!=='saved'||saved.includes(v.id))
    && (!filters.q || (v.name+' '+v.category).toLowerCase().includes(filters.q.toLowerCase()))
    && (!filters.max||v.price<=filters.max) && (!filters.gear || v.gear===filters.gear)
    && v.seats>=filters.seats && (filters.type==='All'||filters.type===v.type));
  if (filters.sort!=='popular') rows.sort((a,b)=>(a.price-b.price)*(filters.sort==='low'?1:-1));
  if (screen!=='saved') rows=rows.filter(v=>available(state.busy,{...plan,vehicle:v.id}));
  $('count').textContent=rows.length;
  $('results').innerHTML=rows.length ? rows.map(card).join('') :
    (screen==='saved'&&!saved.length?blank('No saved vehicles','Tap a heart to keep a vehicle here.'):
    blank('No matching rides','Try different dates or clear your filters.',action('clear','Clear filters')));
}
function catalogue(savedOnly=false) {
  return (savedOnly?`<div class="wrap">${title('Saved vehicles','Shortlisted for your next trip.')}${searchForm()}`:
    `<section class="hero"><div class="wrap">
      <div class="kicker">Self-drive car &amp; bike rentals</div>
      <h1>Find your<br>perfect <em>ride.</em></h1>
      <p>From city streets to coastal escapes.</p></div></section>
      <div class="wrap float">${searchForm()}`)+
    `<section id="fleet"><div class="row heading">
      <h2>${savedOnly?'Your shortlist':'Explore vehicles'} <span id="count" aria-live="polite"></span></h2>
      <div class="line tools">
        ${action('filters',ico('filter')+' Filters'+([filters.max,filters.seats,filters.gear].filter(Boolean).length?' •':''),'border')}
        <label class="border sort">${ico('sort')}<select aria-label="Sort vehicles" id="sort">${options([['popular','Recommended'],['low','Price low to high'],['high','Price high to low']],filters.sort)}</select></label>
      </div>
    </div>
    <div class="row controls"><div class="line chips">${[['All','All vehicles','all'],['Car','Cars','car'],['Bike','Bikes','bike']].map(([value,label,icon])=>`<button class="chip" aria-pressed="${filters.type===value}" data-action="type:${value}">${ico(icon,17)}${label}</button>`).join('')}</div>
      <label class="quick">${ico('search',18)}<input type="search" id="query" aria-label="Search by name" placeholder="Search by name" value="${html(filters.q)}"></label>
    </div>
    <div id="results" class="cards"></div></section></div>`;
}
function billing(t) {
  return `<div class="bill">
    <div class="row"><span>Pickup and return</span><b>${t.city}</b></div>
    <p>${html(fleet.locations[t.city])}</p>
    <div class="row"><span>${fmt(t.start)} – ${fmt(t.end)}</span><b>${duration(totalDays(t))}</b></div>
    <div class="row"><span>${rupees(t.rate)} × ${duration(totalDays(t))}</span><b>${rupees(amount(t))}</b></div>
    <div class="row total"><strong>Total</strong><strong>${rupees(amount(t))}</strong></div>
  </div>`;
}
function details(id) {
  const v=ride(id), ok=available(state.busy,{...plan,vehicle:v.id});
  show('Vehicle details',`<div class="split"><div>
    ${picture(id)}<h2>${v.name}</h2>${specs(v)}<p>${v.description}</p></div>
    <div><h3>Your rental</h3>${billing({...plan,rate:v.price})}
      <p>${ok?'Fuel is excluded. Cancel before the pickup date for a full simulated refund.':'Unavailable on these dates.'}</p>
      ${ok?(server&&!state.user?'<a class="primary full" href="/login?fleet=1">Sign in to book</a>':
      action('checkout:'+id,'Continue to booking '+ico('right'),'primary full')):''}
      ${action('dates','Change dates','quiet full')}</div></div>`,true);
}
function checkout(v,t) {
  const ref=t||{...plan,vehicle:v.id,rate:v.price};
  show(t?'Pay for booking':'Review booking',`<div class="mini">${picture(v.id)}<div><h3>${v.name}</h3><p>${v.category} · ${v.gear}</p></div></div>
    ${billing(ref)}
    <form id="checkout"><fieldset><legend>Payment method</legend>
      <label><input type="radio" name="method" value="UPI" checked>UPI simulator</label>
      <label><input type="radio" name="method" value="Card">Card simulator</label>
      ${t?'':'<label><input type="radio" name="method" value="">Pay later</label>'}
    </fieldset><p class="note">Demo only. No real vehicle will be held and no money will move.</p>
    <button class="primary full">${t?'Simulate payment':'Confirm booking'} · ${rupees(amount(ref))}</button></form>`);
  $('checkout').onsubmit = e=>{
    e.preventDefault();
    const method=new FormData(e.currentTarget).get('method');
    submit(t?{action:'pay',id:t.id,method}:{action:'book',vehicle:v.id,city:ref.city,start:ref.start,end:ref.end,method});
  };
}
async function submit(command) {
  const submitter=modal.querySelector('button.primary');
  submitter.disabled=true;
  try {
    const id=await update(command);
    const t=trip(id);
    const titles={book:'Booking confirmed',cancel:'Booking cancelled',return:'Vehicle returned',pay:'Test payment received'};
    render();
    show(titles[command.action],`<div class="mini">${picture(t.vehicle)}<div><h3>${ride(t.vehicle).name}</h3><p>${t.id}</p>${tag(statusText(t))}</div></div>
      ${billing(t)}<p>${statusText(t)==='Refunded'?'A full simulated refund has been recorded.':statusText(t)==='Unpaid'?'Complete your test payment in My bookings before driving.':'This is a simulated rental.'}</p>
      ${link('bookings','My bookings','primary full')}
      ${t.paid?action('receipt:'+t.id,'Download receipt','quiet full'):''}`);
  } catch(e) {
    submitter.disabled=false;
    error(e.message);
    try { await refresh(); render(); } catch { /* Keep the current view if offline. */ }
  }
}
function tripActions(t) {
  const p=phase(t);
  return `<div class="line">
    ${p==='Payment due'?action('pay:'+t.id,'Pay now','primary'):''}
    ${['Payment due','Upcoming'].includes(p)?action('cancel:'+t.id,'Cancel','border'):''}
    ${p==='Active'?action('return:'+t.id,'Return vehicle','dark'):''}
    ${t.paid?action('receipt:'+t.id,ico('download',16)+' Receipt','border'):''}
    ${['Returned','Cancelled','Completed','Expired'].includes(p)?action('again:'+t.vehicle,'Book again','border'):''}
  </div>`;
}
function tripCard(t) {
  return `<article class="trip panel">
    ${picture(t.vehicle)}<div class="grow"><div class="line"><h3>${ride(t.vehicle).name}</h3>${tag(phase(t))}</div>
      <p>${fmt(t.start)} – ${fmt(t.end)} · ${duration(totalDays(t))}</p>
      <p>${t.city} · ${html(fleet.locations[t.city])}</p>
      <small>${t.id}</small>
    </div><div class="end"><b>${rupees(amount(t))} · ${statusText(t)}</b>${tripActions(t)}</div></article>`;
}
function tripList(rows) {
  return rows.map(tripCard).join('')||blank('No bookings here','Pick a vehicle and choose your travel dates to get started.');
}
function paymentRows(items) {
  if(!items.length) return blank('No transactions here','Payments and refunds appear here after checkout.');
  return `<div class="panel records">${items.map(({trip:t,stamp,type,value})=>`<article class="payment">
    <div class="line"><span class="symbol">${ico('payments',21)}</span><div><b>${ride(t.vehicle).name}</b><small>${t.id}</small></div></div>
    <div>${fmt(stamp)}<small>${t.paid} · Test</small></div>
    ${tag(type)}<strong>${value<0?'−':''}${rupees(Math.abs(value))}</strong>
    ${action('receipt:'+t.id,ico('download',17)+' Receipt','border')}</article>`).join('')}</div>`;
}
function dashboard() {
  const items=transactions(state.trips), open=active();
  const metrics=[['calendar','Current & upcoming',open.length],['payments','Net paid',rupees(items.reduce((a,i)=>a+i.value,0))],
    ['heart','Saved vehicles',saved.length],['car','Trips completed',state.trips.filter(t=>['Returned','Completed'].includes(phase(t))).length]];
  return `<div class="wrap">${title('Dashboard','Your trips and test payments at a glance.',link('explore','Book a ride '+ico('right'),'primary'))}
  <div class="stats">${metrics.map(([icon,text,val])=>`<section class="panel"><span class="symbol">${ico(icon)}</span><p>${text}</p><h2>${val}</h2></section>`).join('')}</div>
  <div class="row subsection"><h2>Next trips</h2>${link('bookings','All bookings →')}</div>
  ${tripList(open.sort((a,b)=>a.start.localeCompare(b.start)).slice(0,2))}
  <div class="row subsection"><h2>Recent payments</h2>${link('payments','View history →')}</div>
  ${items.length?paymentRows(items.slice(0,3)):'<p class="panel">No payments recorded yet.</p>'}</div>`;
}
function receipts(t) {
  const lines=['ROADBOOK    /    DEMO RECEIPT','Simulated payments only. No money was transferred.',
    '',t.id,ride(t.vehicle).name,t.city+' • '+fleet.locations[t.city],
    fmt(t.start)+' – '+fmt(t.end),'INR '+t.rate+' x '+duration(totalDays(t))+' = INR '+amount(t),'',
    ...transactions([t]).reverse().map(x=>[x.stamp,x.type,t.paid,'INR '+x.value].join(' | ')),
    'Net paid INR '+(t.status==='cancelled'?0:amount(t))];
  download(t.id+'.txt',lines.join('\r\n'),'text/plain');
}
function download(filename,text,type) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}));
  a.download=filename;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function exportCSV() {
  const entries=transactions(state.trips).filter(x=>!$('choose').value||x.type===$('choose').value);
  const rows=entries.map(({trip:t,stamp,type,value})=>[t.id,ride(t.vehicle).name,stamp,type,t.paid,value,'Test']);
  const csv=[['Booking','Vehicle','Timestamp','Type','Method','Amount INR','Mode'],...rows]
    .map(r=>r.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(',')).join('\r\n');
  download('Roadbook-payments.csv',csv,'text/csv');
}
function historyPage(payments) {
  const rows=payments?transactions(state.trips):state.trips;
  const choices=payments?['Payment','Refund']:['Upcoming','Active','Payment due','Completed','Returned','Cancelled','Expired'];
  return `<div class="wrap">${title(payments?'Payment history':'My bookings',
    payments?'Test transactions only. Refunds are deducted from your total.':'View your itinerary, complete payments and manage returns.',
    payments&&rows.length?action('export',ico('download')+' Export CSV','border'):link('explore','Explore vehicles','primary'))}
    <div class="row subsection"><h3>${payments?'Transactions':'Reservations'} (${rows.length})</h3>
    <select class="border" id="choose" aria-label="Filter records">${options([['','All '+(payments?'transactions':'bookings')],...choices.map(c=>[c,c])],'')}</select></div>
    <div id="records">${payments?paymentRows(rows):tripList(rows)}</div></div>`;
}
function guide() {
  const faqs=[
    ['Is this a real rental service?', 'This is a working portfolio project with demonstration vehicles and simulated payments. Do not travel to a pickup point or send money.'],
    ['How are dates priced?', 'Each rental runs from the pickup date up to the return date in India. A pickup on the 10th and return on the 12th costs two daily rates. Choose 1 to 30 days, up to a year ahead.'],
    ['Can I pay later?', 'Yes. Select Pay later to hold your chosen dates. Open My bookings and select Pay now before the rental ends. Unpaid bookings expire on the return date.'],
    ['How do cancellations work?', 'You can cancel an unpaid reservation or a paid booking before its pickup date. A paid cancellation adds a full test refund to Payment history. An active rental can be returned early without a refund.'],
    ['Where is my history?',server?'Sign in to access your bookings from any device using this server. Saved hearts stay in this browser. The community listings board is separate from this fleet.':'Bookings, saved vehicles and test transactions stay in this browser on this device. Clear them from the profile menu. No real payment details are requested.']
  ];
  return `<div class="wrap">${title('Rental guide','Plan a trip with Roadbook.')}${faqs.map(([q,a])=>`<details class="panel"><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`;
}
function render() {
  screen=location.hash.slice(1)||'explore';
  if(!['explore','dashboard','bookings','payments','saved','help'].includes(screen)) screen='explore';
  $('nav').innerHTML=nav.map(([key,label,icon])=>`<a href="#${key}" ${screen===key?'aria-current="page"':''}>${ico(icon,18)}${label}</a>`).join('');
  $('personal').innerHTML=`<a href="#saved" aria-label="Saved vehicles" class="round ${screen==='saved'?'on':''}">${ico('heart',21)}${saved.length?'<i></i>':''}</a>
    ${server&&!state.user?'<a href="/login?fleet=1" class="dark">Sign in</a>':
    '<button class="avatar" data-action="profile" aria-label="Profile menu">'+ico('user',19)+ico('down',15)+'</button>'}`;
  $('disclosure').textContent='Demo bookings and payments only. '+(server?'Fleet reservations are shared on this server.':'Data stays in this browser.');
  const auth=server&&!state.user&&['bookings','payments','dashboard'].includes(screen);
  $('content').innerHTML=auth?blank('Sign in to view your account','Manage bookings and payments from your dashboard.','<a class="primary" href="/login?fleet=1">Sign in</a>'):
    ({dashboard,bookings:()=>historyPage(false),payments:()=>historyPage(true),help:guide,
      saved:()=>catalogue(true),explore:()=>catalogue()})[screen]();
  document.title=($('content').querySelector('h1')?.innerText.replace('\n',' ')||'Car & bike rentals')+' · Roadbook';
  if ($('results')) {
    list();
    const form=$('searchform');
    const read=()=>Object.fromEntries(new FormData(form));
    form.onchange=e=>{
      const a=form.elements.start.value, b=form.elements.end;
      if (e.target.name==='start' && a && a<=form.elements.start.max) {
        b.min=Calendar.add(a,1); b.max=Calendar.add(a,30);
        if (!b.value||b.value<a||b.value<b.min||b.value>b.max) b.value=Calendar.add(a,2);
      }
      const next=read();
      if (Calendar.valid(next.start,next.end)) {plan=next;list();}
    };
    form.onsubmit=e=>{
      e.preventDefault();
      plan=read();
      if (screen==='saved') {filters=defaults();location.hash='explore';return;}
      list();
      $('fleet').scrollIntoView({block:'start',behavior:'smooth'});
    };
    $('query').oninput=e=>{filters.q=e.target.value;list();};
    $('sort').onchange=e=>{filters.sort=e.target.value;list();};
  }
  if ($('choose')) $('choose').onchange=e=>{
    const value=e.target.value;
    $('records').innerHTML=screen==='payments'?
      paymentRows(transactions(state.trips).filter(x=>!value||x.type===value)):
      tripList(state.trips.filter(t=>!value||phase(t)===value));
  };
}
function filterDialog() {
  show('Filter vehicles',`<form class="stack" id="filterForm">
    <label>Max daily rate (₹)<input type="number" min="1" max="999999" name="max" value="${filters.max||''}" placeholder="Any price"></label>
    <label>Transmission<select name="gear">${options([['','All transmissions'],['Automatic','Automatic'],['Manual','Manual']],filters.gear)}</select></label>
    <label>Minimum seats<select name="seats">${options([[0,'Any'],[2,'2 seats'],[5,'5 seats'],[7,'7 seats']],filters.seats)}</select></label>
    <div class="row"><button type="button" class="quiet" data-action="clear">Reset all</button><button class="primary">Apply filters</button></div>
  </form>`);
  $('filterForm').onsubmit=e=>{
    e.preventDefault();
    Object.assign(filters,Object.fromEntries(new FormData(e.currentTarget)));
    modal.close(); render();
  };
}
function profile() {
  show('Your profile',`<div class="stack"><p>${server?html(state.user):'Guest · This browser only'}</p>
    ${link('dashboard','Dashboard','border')}${link('saved','Saved vehicles','border')}${link('help','Rental guide','border')}
    ${server?`<a href="/dashboard" class="border">Community listings</a><form method="post" action="/logout"><input type="hidden" name="csrf" value="${state.csrf}"><button class="quiet">Sign out</button></form>`:
    action('reset','Reset demo data','quiet')}</div>`);
}
function handle(key,id,button) {
  if(key==='close') return modal.close();
  if(key==='filters') return filterDialog();
  if(key==='profile') return profile();
  if(key==='export') return exportCSV();
  if(key==='clear'){filters=defaults();modal.close();render();}
  if(key==='type'){
    filters.type=id;
    for (const chip of button.parentElement.children) chip.setAttribute('aria-pressed',chip===button);
    list();
  }
  if(key==='save'){
    const n=Number(id);
    const next=saved.includes(n)?saved.filter(i=>i!==n):[...saved,n];
    localStorage.setItem(userKey,JSON.stringify(next));
    saved=next;
    render();
    toast(saved.includes(n)?'Saved to your shortlist':'Removed from saved vehicles');
  }
  if(key==='dates'){
    modal.close();
    $('searchform').scrollIntoView({block:'center'});
    $('searchform').elements.start.focus({preventScroll:true});
  }
  if(key==='again'){
    plan.start=Calendar.today(); plan.end=Calendar.add(plan.start,2);
    filters=defaults(); location.hash='explore';
    window.addEventListener('hashchange',()=>details(Number(id)),{once:true});
  }
  if(key==='view'){
    if(!$('searchform').reportValidity())return;
    details(Number(id));
  }
  if(key==='checkout')checkout(ride(id));
  if(key==='pay')checkout(ride(trip(id).vehicle),trip(id));
  if(key==='receipt')receipts(trip(id));
  if(key==='cancel'||key==='return'){
    const t=trip(id);
    show(key==='cancel'?'Cancel this booking?':'Return this vehicle?',
      `<h3>${ride(t.vehicle).name}</h3>${billing(t)}
      <p>${key==='return'?'This ends the trip now. The original total stays the same.':t.paid?'The full amount will be refunded in the simulator.':'No payment was made. Your reserved dates will be released.'}</p>
      <div class="row">${action('close','Go back','border')}${action('confirm:'+id,key==='return'?'Confirm return':'Confirm cancellation')}</div>`);
    modal.querySelector('.primary').onclick=()=>submit({action:key,id});
  }
  if(key==='reset'&&!server) show('Reset this demo?',`<p>Remove all local bookings, saved vehicles and test payments in this browser?</p><div class="row">${action('close','Keep data','border')}${action('erase','Reset demo')}</div>`);
  if(key==='erase'&&!server){
    localStorage.removeItem(ledger);localStorage.removeItem(userKey);
    modal.close();location.reload();
  }
}
document.addEventListener('click',e=>{
  if(e.target.closest('a[href^="#"]')&&modal.open)modal.close();
  const b=e.target.closest('[data-action]');
  if(!b)return;
  const [key,id]=b.dataset.action.split(':');
  try {handle(key,id,b);} catch(err){error(err.message);}
});
window.addEventListener('hashchange',()=>{
  if(!fleet)return;
  modal.close();render();window.scrollTo(0,0);
});
window.addEventListener('storage',async e=>{
  if ([ledger,userKey].includes(e.key)) {await refresh();render();}
});
async function init() {
  try {
    fleet=await json('./fleet.json');
    await refresh();
    render();
  } catch(e) {
    $('content').innerHTML=blank('Unable to load Roadbook',html(e.message),action('retry','Try again'));
    $('content').querySelector('button').onclick=()=>location.reload();
  }
}
init();
