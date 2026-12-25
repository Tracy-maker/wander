const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const browserOpts=process.env.WW_TEST_CHROMIUM?{executablePath:process.env.WW_TEST_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']}:{};
for(const width of [390,1280])test('repeat public city Explore/Food reuses two exact queries; a new category fetches once at '+width,async t=>{
 const b=await chromium.launch(browserOpts);t.after(()=>b.close());
 const p=await b.newPage({viewport:{width,height:900},timezoneId:'Australia/Melbourne',reducedMotion:'reduce'});
 const queries=[];
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base.origin)return r.abort();
  if(u.pathname==='/api/discover'){
   queries.push(u.search);
   const food=u.searchParams.get('type')==='restaurants',category=u.searchParams.get('category')??'';
   return r.fulfill({json:{retrievedAt:new Date().toISOString(),places:[{id:food?'food':category||'museum',name:food?'Fixture restaurant':category?'Fixture gallery':'Fixture museum',kind:food?'restaurant':'museum',latitude:-37.8136,longitude:144.9631,rating:null}]}});
  }
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{}});
  return r.continue();
 });
 await p.goto(base.origin+'/attractions?destination=Melbourne%2C%20Australia&lat=-37.8136&lng=144.9631');
 const heading=name=>p.getByRole('region',{name:'Nearby places'}).getByRole('heading',{name,exact:true});
 await heading('Fixture museum').waitFor();
 for(const [label,name] of [['Food & Drink','Fixture restaurant'],['Sightseeing','Fixture museum'],['Food & Drink','Fixture restaurant'],['Sightseeing','Fixture museum']]){
  await p.getByRole('button',{name:label,exact:true}).click();await heading(name).waitFor();
 }
 assert.equal(queries.length,2);assert.equal(new Set(queries).size,2);
 await p.getByLabel('Place type',{exact:true}).selectOption('culture');
 await heading('Fixture gallery').waitFor();assert.equal(queries.length,3);
 assert.equal(await heading('Fixture museum').count(),0);
 await p.getByLabel('Place type',{exact:true}).selectOption('');
 await heading('Fixture museum').waitFor();assert.equal(queries.length,3);
});
test('Agenda calendar does not fetch optional below-fold nearby data; scrolling activates it and real UI remains operable',async t=>{
 const b=await chromium.launch(browserOpts);t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:844},timezoneId:'Australia/Melbourne',reducedMotion:'reduce'});
 const actual=[];
 await p.clock.setFixedTime(new Date('2027-04-25T02:00:00Z'));
 await p.route('**/*',r=>{
  const u=new URL(r.request().url()),q=u.searchParams;
  if(u.origin!==base.origin)return r.abort();
  if(u.pathname==='/api/events'){actual.push('events');return r.fulfill({json:{events:[{id:'e',title:'Fixture event',start:'2027-04-25',end:'2027-04-25',source:'Fixture',cost:'free'}],sources:['Fixture']}});}
  if(u.pathname==='/api/city-guide'){
   actual.push(q.get('mode')+':'+(q.get('city')??''));
   if(q.get('mode')==='nearby')return r.fulfill({json:{cities:[]}});
   return r.fulfill({json:{places:[{id:'near',name:'Fixture nearby sight',kind:'museum',latitude:Number(q.get('lat')),longitude:Number(q.get('lng')),source:'Fixture'}]}});
  }
  if(u.pathname==='/api/discover'){actual.push('food');return r.fulfill({json:{places:[{id:'caf',name:'Fixture café',latitude:Number(q.get('lat')),longitude:Number(q.get('lng')),kind:'cafe',rating:null}]}});}
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{}});
  return r.continue();
 });
 await p.goto(base.origin+'/events?destination=Melbourne%2C%20Australia&lat=-37.8136&lng=144.9631&date=2027-04-25');
 await p.getByRole('heading',{name:'Fixture event',exact:true}).waitFor();
 const nearby=p.getByRole('complementary',{name:/Nearby City attractions/i});
 await nearby.waitFor();
 assert.ok((await nearby.boundingBox()).y>=844);
 assert.deepEqual(actual,['events']);
 await nearby.scrollIntoViewIfNeeded();
 await nearby.getByRole('heading',{name:'Fixture nearby sight',exact:true}).waitFor();
 assert.equal(actual.filter(x=>x==='nearby:').length,1);
 assert.equal(actual.filter(x=>x==='attractions:Geelong').length,1);
 await nearby.getByRole('combobox',{name:'What to see'}).selectOption({label:'Food & Drink'});
 await nearby.getByRole('heading',{name:'Fixture café',exact:true}).waitFor();
 assert.equal(actual.filter(x=>x==='food').length,1);
 assert.equal(await p.getByRole('heading',{name:'Fixture event',exact:true}).count(),1);
});
