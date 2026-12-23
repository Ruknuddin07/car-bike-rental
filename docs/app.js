'use strict';
const $ = id => document.getElementById(id);
const pct = n => (n*100).toFixed(1)+'%';
const meter = fraction => '<div class="meter"><i style="width:'+pct(Math.max(0,Math.min(1,fraction)))+'"></i></div>';
const pills = items => '<div class="chips">'+items.map(x=>'<span class="pill">'+x+'</span>').join('')+'</div>';
function presets(items, field, run) {
  items.forEach(([name,value]) => {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => { $(field).value = value; run(); };
    $('presets').append(button);
  });
}

const rentals=new Map();
const money=n=>'₹'+n.toLocaleString('en-IN');
function render(){
  const days=Number($('days').value),type=$('type').value;
  $('length').textContent=days;
  let available=0;
  $('fleet').innerHTML=data.map(([name,kind,rate],i)=>{
    if(type!=='All' && type!==kind)return '';
    const booked=rentals.has(i);
    if(!booked)available++;
    const n=booked?rentals.get(i):days;
    return '<article><div class="row"><h3>'+name+'</h3><small>'+kind+'</small></div>'+
      '<p>'+money(rate)+' per day × '+n+(n===1?' day':' days')+'</p>'+
      '<div class="row"><b>'+money(rate*n)+'</b><button class="'+(booked?'':'primary')+'" data-id="'+i+'" aria-label="'+(booked?'Return ':'Rent ')+name+'">'+(booked?'Return':'Rent')+'</button></div></article>';
  }).join('');
  $('count').textContent=available+' available';
  let total=0;
  $('mine').innerHTML=Array.from(rentals,([i,n])=>{
    total+=data[i][2]*n;
    return '<p>'+data[i][0]+' · '+n+(n===1?' day':' days')+'</p>';
  }).join('')+(rentals.size?'<h3>Total · '+money(total)+'</h3>':'<p>No active rentals. Choose a vehicle to try it.</p>');
}
$('fleet').onclick=e=>{
  const i=Number(e.target.dataset.id);
  if(!data[i])return;
  if(rentals.has(i))rentals.delete(i);
  else rentals.set(i,Number($('days').value));
  render();
};
$('type').onchange=$('days').oninput=render;
$('reset').onclick=()=>{rentals.clear();$('days').value=2;$('type').value='All';render()};
$('type').value='All';
render();
