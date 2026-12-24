'use strict';
// Calendar days are local to the fleet. Convert date-only strings via UTC for arithmetic.
const Calendar = {
  today: () => new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit'
  }).format(new Date()),
  add: (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0,10),
  days: (start,end) => (Date.parse(end) - Date.parse(start)) / 86400000,
  valid(start,end) {
    const today = this.today();
    return [start,end].every(d => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) &&
      this.add(d,0) === d) && start >= today && start <= this.add(today,365)
      && this.days(start,end) >= 1 && this.days(start,end) <= 30;
  }
};

function phase(trip, day = Calendar.today()) {
  if (trip.status === 'cancelled') return 'Cancelled';
  if (trip.status === 'returned') return 'Returned';
  if (trip.end <= day) return trip.paid ? 'Completed' : 'Expired';
  if (!trip.paid) return 'Payment due';
  return trip.start > day ? 'Upcoming' : 'Active';
}

const amount = t => t.rate * Calendar.days(t.start, t.end);
function transactions(trips) {
  const items = [];
  for (const trip of trips) {
    if (!trip.paid) continue;
    items.push({trip, type:'Payment', stamp:trip.charged, value:amount(trip)});
    if (trip.status === 'cancelled') {
      items.push({trip, type:'Refund', stamp:trip.closed, value:-amount(trip)});
    }
  }
  return items.sort((a,b) => Date.parse(b.stamp)-Date.parse(a.stamp));
}

function busyDays(trips) {
  const busy = [];
  for (const t of trips) {
    if (t.status !== 'booked') continue;
    const n = Math.min(30, Calendar.days(t.start,t.end));
    for (let i = 0; i < n; i++) busy.push([t.vehicle,t.city,Calendar.add(t.start,i)]);
  }
  return busy;
}

function available(busy, {vehicle,city,start,end}) {
  return !busy.some(([id,place,day]) => vehicle === id && city === place && start <= day && day < end);
}

// A browser-local ledger mirrors the Flask actions on static GitHub Pages.
function change(trips, command, fleet) {
  const {action,id,vehicle,city,start,end,method = ''} = command;
  const stamp = new Date().toISOString();
  if (!['','UPI','Card'].includes(method)) throw Error('Unknown test payment method.');
  if (action === 'book') {
    const ride = fleet.vehicles.find(v => v.id === vehicle);
    if (!ride || !Object.hasOwn(fleet.locations, city) || !Calendar.valid(start,end)) {
      throw Error('Select a city and a rental of 1–30 days.');
    }
    if (!available(busyDays(trips),command)) throw Error('These dates are already reserved.');
    const code = 'RB-' + crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
    trips.unshift({id:code,vehicle,city,start,end,rate:ride.price,created:stamp,status:'booked',
      paid:method,charged:method ? stamp : null,closed:null});
    return code;
  }
  const t = trips.find(t => t.id === id);
  if (!t || t.status !== 'booked') throw Error('This booking has changed.');
  if (action === 'pay' && !t.paid && method && t.end > Calendar.today()) {
    t.paid = method;
    t.charged = stamp;
  } else if (action === 'cancel' && (!t.paid || t.start > Calendar.today())) {
    t.status = 'cancelled';
    t.closed = stamp;
  } else if (action === 'return' && phase(t) === 'Active') {
    t.status = 'returned';
    t.closed = stamp;
  } else throw Error('That action is no longer available.');
  return t.id;
}
if (typeof module !== 'undefined') module.exports = {Calendar,phase,transactions,busyDays,available,change,amount};
