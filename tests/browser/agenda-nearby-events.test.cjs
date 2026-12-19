const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');
for(const width of [390,1280])test('nearby events are opt-in and stay off the local calendar at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},timezoneId:'Europe/Madrid'});
 await p.clock.setFixedTime(new Date('2026-12-27T10:00:00Z'));
 const polan={name:'Polán',country:'ES',zone:'Europe/Madrid',lat:39.788,lng:-4.168};
 const toledo={...polan,name:'Toledo',lat:39.863,lng:-4.025};
 await p.addInitScript(value=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:value,manual:true})),polan);
 const requests=[];
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/city-guide')return r.fulfill({json:{cities:[toledo],places:[]}});
  if(u.pathname==='/api/events'){
   const [city,from,to]=['city','from','to'].map(field=>u.searchParams.get(field));
   requests.push([city,from,to]);
   return r.fulfill({json:{coverage:'single-source',events:city==='Toledo'?[{id:'venue-event',title:'Fixture museum exhibition',venue:'Fixture town museum',start:from,source:'Fixture official calendar',latitude:39.861,longitude:-4.024,url:'https://example.test/museum'}]:[]}});
  }
  return r.continue();
 });
 await p.goto(base+'/events');
 const calendar=p.getByRole('region',{name:'Travel city monthly events calendar'});
 await calendar.getByText('No verified listings for today.',{exact:true}).waitFor();
 assert.ok(requests.length>=1);
 assert.deepEqual([...new Set(requests.map(JSON.stringify))].map(JSON.parse),[['Polán','2026-12-01','2026-12-31']]);
 await p.getByRole('button',{name:'Check nearby events',exact:true}).click();
 const results=p.getByRole('region',{name:'Events in nearby areas'});
 await results.getByRole('link',{name:/Fixture museum exhibition/}).waitFor();
 assert.match(await results.innerText(),/2026-12-27.*straight-line distance.*Fixture official calendar.*Toledo/);
 assert.equal(await calendar.getByText('No verified listings for today.',{exact:true}).count(),1);
 assert.equal(await calendar.getByRole('button',{name:/^2026-12-27 · coverage incomplete/}).count(),1);
 assert.deepEqual(requests.filter(([city])=>city!=='Polán'),[['Toledo','2026-12-27','2026-12-27']]);
 const count=requests.length;
 await calendar.getByRole('button',{name:/^2026-12-28 ·/}).click();
 assert.equal(await p.getByRole('link',{name:/Fixture museum exhibition/}).count(),0);
 assert.equal(requests.length,count);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
