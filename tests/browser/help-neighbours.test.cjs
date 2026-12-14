const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
const stations=[
 ['Weather','weather','/weather','Rain later, says the forecast.','I’ll pack a rain jacket.'],
 ['Explore','explore','/attractions','Looking for a café?','Yes. I’ll check Explore.'],
 ['Events','events','/events','Night market this weekend.','I’ll check when it starts.'],
 ['My Trip','trip','/trip','When’s the lookout?','Day 2, in My Trip.'],
 ['Currency','currency','/currency','Exchanging money?','I’ll compare rates and fees.'],
];
async function launch(t,width,reducedMotion='no-preference'){
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width,height:900},reducedMotion,isMobile:width<600,hasTouch:width<600});p.setDefaultTimeout(10000);
 await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await p.goto(base+'/help');return p;
}
async function confirmScene(p,i){
 const [label,key,target,question,answer]=stations[i];
 const trail=p.getByRole('region',{name:'The island trail'});
 const art=trail.getByRole('figure',{name:label+' illustration'});
 const img=art.getByRole('img');
 const dialogue=trail.getByRole('group',{name:'Scene conversation'});
 await img.waitFor();
 assert.equal(await img.getAttribute('src'),'/guide/coast-'+key+'-traveler.webp');
 assert.deepEqual(await img.evaluate(async x=>{await x.decode();return [x.naturalWidth,x.naturalHeight];}),[960,640]);
 assert.equal(await art.locator('img').count(),1,'the interaction is in the art, not in character overlays');
 await dialogue.getByText(question,{exact:true}).waitFor();
 await dialogue.getByText(answer,{exact:true}).waitFor();
 assert.equal(await dialogue.locator('p').count(),2);
 assert.equal(await dialogue.getByText('Traveler',{exact:true}).count(),1);
 assert.equal(await dialogue.getByText(/\bRita\b/i).count(),0);
 const fits=await art.evaluate(figure=>{
  const frame=figure.getBoundingClientRect(),b=Array.from(figure.querySelectorAll('.ww-scene-bubble')).map(el=>el.getBoundingClientRect());
  return b.length===2&&b.every(r=>r.left>=frame.left-1&&r.right<=frame.right+1&&r.top>=frame.top-1&&r.bottom<=frame.bottom+1)&&!(b[0].left<b[1].right&&b[0].right>b[1].left&&b[0].top<b[1].bottom&&b[0].bottom>b[1].top);
 });assert.ok(fits,'dialogue fits within the scene, without overlapping');

 const [links,steps]=await Promise.all([trail.locator('.ww-journey-links a[href="'+target+'"]').boundingBox(),trail.locator('.ww-landing-steps').boundingBox()]);
 assert.ok(links&&steps&&links.y<steps.y);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}
for(const width of [320,390,768,1280])test('direct stations show the correct conversation without motion at '+width,async t=>{
 const p=await launch(t,width,'reduce');
 const nav=p.getByRole('navigation',{name:'Journey stops'});
 await p.getByRole('button',{name:'Jump to stops',exact:true}).click();
 for(let i=0;i<stations.length;i++){
  const button=nav.getByRole('button',{name:stations[i][0],exact:true});
  await button.click();await confirmScene(p,i);
  assert.equal(await button.getAttribute('aria-current'),'step');
 }
});
test('clicking a station walks along the map until Jump to stops is explicitly chosen',async t=>{
 const p=await launch(t,390);const trail=p.getByRole('region',{name:'The island trail'});
 const stops=trail.getByRole('navigation',{name:'Journey stops'}),status=trail.getByText('Walking to the next island…');
 await stops.getByRole('button',{name:'Weather',exact:true}).click();await status.waitFor();
 const walker=trail.locator('.ww-map-hiker');
 const before=await walker.boundingBox();
 await p.waitForTimeout(410);
 const after=await walker.boundingBox();
 assert.ok(before&&after&&(Math.abs(before.x-after.x)>1||Math.abs(before.y-after.y)>1),'the traveler moves along the map');
 await confirmScene(p,0);
 const chat=trail.getByRole('group',{name:'Scene conversation'});
 await chat.locator('.ww-scene-bubble-1').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
 assert.equal(await chat.locator('.ww-scene-bubble-1').evaluate(el=>getComputedStyle(el).opacity),'1');
 await trail.getByRole('button',{name:'Replay conversation',exact:true}).click();
 assert.ok(await chat.locator('.ww-scene-bubble-1').evaluate(el=>Number(getComputedStyle(el).opacity)<1));
 await stops.getByRole('button',{name:'My Trip',exact:true}).click();await status.waitFor();
 await confirmScene(p,3);
 await trail.getByRole('button',{name:'Jump to stops',exact:true}).click();
 await stops.getByRole('button',{name:'Currency',exact:true}).click();await confirmScene(p,4);
 assert.equal(await trail.locator('.ww-journey-story').getAttribute('data-phase'),'landed');
 assert.equal(await status.count(),0);
});
