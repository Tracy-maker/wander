const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
const cities=[{name:'Tokyo',zone:'Asia/Tokyo',lat:35.6762,lng:139.6503},{name:'Osaka',zone:'Asia/Tokyo',lat:34.69,lng:135.5},{name:'Seoul',zone:'Asia/Seoul',lat:37.56,lng:126.97}];
const fixtureNow='2026-12-22T14:59:59Z';
for(const width of [320,390,834,1024,1280,1440])test('clock atlas '+width+' shows only actual saved cities, collision-safe time and country labels',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});
 await page.clock.install({time:new Date(fixtureNow)});
 await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:original.call(this,type,...args);};});
 await page.route('**/*',route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
 for(let count=0;count<=3;count++){
  await page.goto(new URL('/time',base).href);
  await page.evaluate(({cities,count})=>localStorage.setItem('wanderwhiz.clock.preferences.v1',JSON.stringify({home:null,favorites:cities.slice(0,count)})),{cities,count});
  await page.reload();
  const board=page.getByRole('region',{name:'My city clocks'});
  await board.getByText(count+'/3 saved',{exact:true}).waitFor();
  assert.equal(await board.locator('.ww-atlas-note').count(),count+1);
  assert.equal(await board.locator('.ww-atlas-rail i').count(),count+1);
  assert.equal(await board.getByText('Melbourne',{exact:true}).count(),0);
  const geometry=await board.locator('.ww-atlas-note').evaluateAll(nodes=>nodes.map(n=>{const b=n.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,at:Number(n.dataset.at)}}));
  assert.ok(geometry.every(n=>n.at<.1||n.at>99.9),JSON.stringify(geometry));
  for(let i=0;i<geometry.length;i++)for(let j=i+1;j<geometry.length;j++)assert.ok(geometry[i].right<=geometry[j].left+1||geometry[j].right<=geometry[i].left+1||geometry[i].bottom<=geometry[j].top+1||geometry[j].bottom<=geometry[i].top+1,JSON.stringify(geometry));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(count===3){
   await page.clock.runFor(1200);
   await board.locator('.ww-device-clock strong').filter({hasText:/00:00/}).waitFor();
   await board.getByRole('button',{name:'Tokyo',exact:true}).click();
   await page.getByRole('heading',{name:'Tokyo',exact:true}).waitFor();
   assert.match(await page.locator('.ww-solar-readout h2').textContent(),/Tokyo JP/);
   assert.equal(await board.getByRole('button',{name:'Remove Tokyo'}).count(),1);
   if(process.env.CLOCK_BOARD_SCREENSHOTS)await board.screenshot({path:process.env.CLOCK_BOARD_SCREENSHOTS+'/atlas-dense-'+width+'.png'});
   await page.evaluate(()=>document.documentElement.style.fontSize='200%');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.evaluate(()=>document.documentElement.style.fontSize='');
  }
 }
 // Melbourne is a quick clock; its title remains one line with verified AU.
 await page.getByRole('navigation',{name:'Quick world clocks'}).getByRole('button',{name:'Melbourne',exact:true}).click();
 const title=page.locator('.ww-solar-readout h2');
 await title.filter({hasText:'Melbourne AU'}).waitFor();
 const metrics=await title.evaluate(e=>({h:e.clientHeight,line:parseFloat(getComputedStyle(e).lineHeight),w:e.clientWidth,scroll:e.scrollWidth}));
 assert.ok(metrics.h<=metrics.line+2&&metrics.scroll<=metrics.w+1,JSON.stringify(metrics));
});
