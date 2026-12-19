const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const server=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const samples=[
 [{name:'Polán, Castille-La Mancha, Spain',country:'ES',zone:'Europe/Madrid',lat:39.788,lng:-4.168},'Christmas Day','Polán municipal agenda'],
 [{name:'Hanbao, Taiwan',country:'TW',zone:'Asia/Taipei',lat:23.97,lng:120.36},'Constitution Day','Fangyuan Township notices'],
];
for(const width of [390,1280])test('country and region holiday data reaches small towns at '+width,async t=>{
 const b=await chromium.launch();t.after(()=>b.close());
 for(const [city,holiday,link] of samples){
  const p=await b.newPage({viewport:{width,height:850},timezoneId:city.zone});
  await p.clock.setFixedTime(new Date('2026-12-15T10:00:00Z'));
  await p.addInitScript(value=>localStorage.setItem('wanderwhiz.event.destination.v1',JSON.stringify({primary:value,manual:true})),city);
  await p.route('**/*',r=>{const u=new URL(r.request().url());
   if(u.origin!==new URL(server).origin)return r.abort();
   if(u.pathname==='/api/city-guide')return r.fulfill({json:{places:[],cities:[]}});
   if(u.pathname==='/api/events')return r.fulfill({json:{events:[],coverage:'single-source',sources:['Ticket Fairy']}});
   return r.continue();
  });
  await p.goto(server+'/events');
  await p.getByText('No verified listings for today.',{exact:true}).waitFor();
  await p.getByRole('link',{name:new RegExp(link)}).waitFor();
  const x=p.getByRole('button',{name:/^2026-12-25 ·/});
  assert.match(await x.getAttribute('aria-label'),/public holiday/i);
  await x.click();
  await p.getByText(holiday,{exact:true}).waitFor();
  assert.equal(await p.getByText('Holiday dates are not verified for this location and year.').count(),0);
  await p.close();
 }
});
