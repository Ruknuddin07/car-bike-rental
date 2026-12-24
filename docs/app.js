'use strict';
const $ = id => document.getElementById(id);
const money = n => '₹' + n.toLocaleString('en-IN');
const fleet = data.map(([name, kind, rate], id) => ({name, kind, rate, id}));
const key = 'roadbook.demo.v1';
let view = 'all';
let trips = [];
try {
  const saved = JSON.parse(sessionStorage.getItem(key));
  if (Array.isArray(saved)) {
    trips = saved.filter(t => t && Number.isInteger(t.id) && fleet[t.id] &&
      Number.isInteger(t.days) && t.days >= 1 && t.days <= 30 &&
      Number.isFinite(t.start) && (t.end === null || Number.isFinite(t.end)));
  }
} catch { /* Storage is optional, including when opening index.html locally. */ }

function notice(text = '') {
  $('message').hidden = !text;
  $('message').textContent = text;
}

function save(text) {
  try { sessionStorage.setItem(key, JSON.stringify(trips)); }
  catch { text += ' Storage unavailable. Changes last until refresh.'; }
  notice(text);
  render();
}

function current(id) {
  return trips.find(t => t.id === id && t.end === null);
}

function selectView(next) {
  view = next;
  for (const button of document.querySelectorAll('.tabs button')) {
    if (button.id === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  $('filters').hidden = view !== 'all';
  notice();
  render();
}

function element(tag, parent, text, style) {
  const el = document.createElement(tag);
  if (style) el.className = style;
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}

const when = time => new Date(time).toLocaleDateString('en-IN',
  {day:'numeric', month:'short', year:'numeric'});

function drawCard(vehicle, trip) {
  const {kind, name, rate, id} = vehicle;
  const days = trip ? trip.days : $('days').valueAsNumber;
  const valid = Boolean(trip) || $('days').validity.valid;
  const card = element('article', $('fleet'), '', 'card');
  const art = element('div', card, '', 'art ' + kind.toLowerCase());
  const image = element('img', art);
  image.alt = '';
  image.src = kind.toLowerCase() + '.svg';
  element('span', art, kind, 'tag');
  const info = element('div', card, '', 'info');
  const returned = trip && trip.end !== null;
  element('small', info, returned ? 'Returned' : trip ? 'Your rental' : 'Available',
    trip ? 'busy' : 'free');
  element('h2', info, name);
  element('p', info, money(rate) + ' / day' + (valid ?
    ' × ' + days + (days === 1 ? ' day' : ' days') : ''));
  if (trip) {
    element('p', info, returned ? 'Returned ' + when(trip.end) :
      'Due ' + when(trip.start + days * 86400000));
  }
  const row = element('div', info, '', 'actions');
  element('strong', row, valid ? money(rate * days) + ' total' : 'Choose 1–30 days');
  if (returned) return;
  const action = element('button', row, trip ? 'Return' : 'Rent now', trip ? 'outline' : '');
  action.setAttribute('aria-label', (trip ? 'Return ' : 'Rent ') + name);
  action.disabled = !valid;
  action.onclick = () => {
    if (trip) {
      trip.end = Date.now();
      save(name + ' returned. See History for the trip summary.');
    } else if (!current(id) && valid) {
      trips.unshift({id, days, start:Date.now(), end:null});
      save(name + ' rented for ' + money(rate * days) + '. See My rentals to return it.');
    }
    const target = $('fleet').querySelectorAll('button');
    const next = Array.from(target).find(b => b.getAttribute('aria-label').endsWith(' ' + name));
    (next || $(view)).focus({preventScroll:true});
  };
}

function render() {
  const active = trips.filter(t => t.end === null);
  $('badge').textContent = '(' + active.length + ')';
  $('fleet').replaceChildren();
  $('title').textContent = {all:'Explore vehicles', active:'My rentals', history:'Trip history'}[view];
  if (view === 'all') {
    const q = $('search').value.trim().toLowerCase();
    const kind = $('kind').value;
    const budget = $('budget').value;
    const rows = fleet.filter(v => v.name.toLowerCase().includes(q) &&
      (!kind || kind === v.kind) && (!budget || v.rate <= Number(budget)));
    const sort = $('sort').value;
    if (sort) rows.sort((a,b) => (a.rate - b.rate) * (sort === 'low' ? 1 : -1));
    $('count').textContent = rows.filter(v => !current(v.id)).length + ' of ' + rows.length + ' available';
    for (const vehicle of rows) drawCard(vehicle, current(vehicle.id));
  } else {
    const rows = view === 'active' ? active : trips;
    $('count').textContent = view === 'active' ?
      money(active.reduce((s,t) => s + fleet[t.id].rate * t.days, 0)) + ' estimated total' :
      rows.length + (rows.length === 1 ? ' trip' : ' trips');
    for (const trip of rows) drawCard(fleet[trip.id], trip);
  }
  if (!$('fleet').childElementCount) {
    const box = element('div', $('fleet'), '', 'empty');
    element('h2', box, view === 'all' ? 'No matching vehicles' : 'No trips here yet');
    element('p', box, view === 'all' ? 'Try another name or increase your budget.' :
      'Explore the fleet to start a demo rental.');
    element('button', box, view === 'all' ? 'Clear filters' : 'Explore vehicles').onclick = () => {
      $('filters').reset();
      selectView('all');
    };
  }
}

for (const button of document.querySelectorAll('.tabs button')) {
  button.onclick = () => selectView(button.id);
}
$('filters').onsubmit = event => event.preventDefault();
$('filters').oninput = () => { notice(); render(); };
// The native reset event fires before the browser restores field values.
$('filters').onreset = () => requestAnimationFrame(() => { notice(); render(); });
$('reset').onclick = () => {
  trips = [];
  $('filters').reset();
  selectView('all');
  try { sessionStorage.removeItem(key); } catch { /* Memory already reset. */ }
};
render();
