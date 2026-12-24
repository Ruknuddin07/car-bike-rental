const test = require('node:test');
const assert = require('node:assert/strict');
const { Calendar, phase, transactions, busyDays, available, change } = require('./docs/data.js');
const fleet = require('./docs/fleet.json');
const today = Calendar.today();
const future = {action:'book', city:'Bengaluru', vehicle:2, start:Calendar.add(today,1), end:Calendar.add(today,4)};

test('pay later, cancel once, refund in full, release dates', () => {
  const trips = [];
  const id = change(trips, future, fleet);
  assert.equal(phase(trips[0]),'Payment due');
  assert.throws(()=>change(trips, future, fleet));
  assert.equal(available(busyDays(trips), {...future,start:future.end,end:Calendar.add(today,5)}),true);
  change(trips,{action:'pay',id,method:'UPI'},fleet);
  assert.equal(phase(trips[0]),'Upcoming');
  assert.throws(()=>change(trips,{action:'pay',id,method:'Card'},fleet));
  change(trips,{action:'cancel',id},fleet);
  assert.deepEqual(transactions(trips).map(t=>t.value).sort((a,b)=>a-b),[-2550,2550]);
  assert.throws(()=>change(trips,{action:'cancel',id},fleet));
  assert.equal(busyDays(trips).length,0);
});

test('start today, return early, retain original charge', () => {
  const trips = [];
  const id = change(trips,{...future,start:today,method:'Card'},fleet);
  assert.equal(phase(trips[0]),'Active');
  assert.throws(()=>change(trips,{action:'cancel',id},fleet));
  change(trips,{action:'return',id},fleet);
  assert.equal(phase(trips[0]),'Returned');
  assert.equal(transactions(trips)[0].value,3400);
});

test('booking limits, adjacent days and month boundaries', () => {
  assert.equal(Calendar.days('2028-02-28','2028-03-01'),2);
  assert.equal(Calendar.valid(today,today),false);
  assert.equal(Calendar.valid(today,Calendar.add(today,30)),true);
  assert.equal(Calendar.valid(today,Calendar.add(today,31)),false);
  assert.throws(()=>change([],{...future,vehicle:0},fleet));
  assert.throws(()=>change([],{...future,city:'Somewhere'},fleet));
});
