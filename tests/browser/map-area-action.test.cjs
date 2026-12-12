const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw new Error('Local test server required');
for(const width of [390,1280])test('area search is in the map toolbar and runs only on click at '+width,async()=>{
 const b=await chromium.launch();
 try{
  const p=await b.newPage({viewport:{width,height:900}});
  const calls=[];
  await p.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_,fail)=>fail({code:1})}}));
  await p.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.pathname==='/api/discover'){
    const [lat,lng]=['lat','lng'].map(k=>Number(u.searchParams.get(k)));
    calls.push({lat,lng});
    return r.fulfill({json:{places:[{id:'garden',name:'Test garden',latitude:lat,longitude:lng,kind:'park'}]}});
   }
   return u.origin===new URL(base).origin?r.continue():r.abort();
  });
  await p.goto(base+'/attractions');
  await p.getByLabel('City or coordinates').fill('-37.81,144.96');
  await p.getByRole('button',{name:'Search',exact:true}).click();
  const area=p.getByRole('button',{name:'Search this area',exact:true});
  await p.getByRole('heading',{name:'Test garden',exact:true}).waitFor();
  assert.equal(await area.count(),0);
  const initial=calls.length;
  await p.getByRole('button',{name:'Move map',exact:true}).click();
  const canvas=p.locator('.leaflet-container');
  await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox();
  await p.mouse.move(box.x+box.width*.70,box.y+box.height*.36);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width*.29,box.y+box.height*.36,{steps:9});
  await p.mouse.up();
  await area.waitFor();
  assert.equal(calls.length,initial);
  assert.equal(await p.locator('.ww-map-controls').getByRole('button',{name:'Search this area',exact:true}).count(),1);
  const toggle=p.getByRole('button',{name:'Done exploring',exact:true});
  await toggle.hover();
  await toggle.focus();
  const colors=await toggle.evaluate(el=>{const s=getComputedStyle(el);return [s.color,s.backgroundColor];});
  assert.deepEqual(colors,['rgb(22, 71, 66)','rgb(220, 238, 228)']);
  assert.equal(await p.getByText(/Looking somewhere new/).count(),0);
  const bounds=await area.boundingBox();
  assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=width && bounds.height>=43);
  await area.click();
  await p.waitForFunction(()=>!document.querySelector('.ww-map-search-area'));
  await p.getByRole('heading',{name:'Test garden',exact:true}).waitFor();
  assert.equal(calls.length,initial+1);
  assert.notDeepEqual(calls[0],calls.at(-1));
 }finally{await b.close();}
});
