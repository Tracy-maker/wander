const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
const stations=[
 ['Weather','weather','/weather'],
 ['Explore','explore','/attractions'],
 ['Agenda','events','/events'],
 ['My Trip','trip','/trip'],
 ['Currency','currency','/currency'],
];
const removedDialogue=/Looking for a café|I’ll check Explore|Night market this weekend|I’ll check when it starts|Rain’s due later|I’ll pack a rain jacket|When’s the lookout|Day 2, in My Trip|Exchanging money|I’ll compare rates and fees/;
async function launch(t,width,reducedMotion='no-preference'){
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width,height:900},reducedMotion,isMobile:width<600,hasTouch:width<600});p.setDefaultTimeout(10000);
 await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await p.goto(base+'/help');return p;
}
async function confirmScene(p,i){
 const [label,key,target]=stations[i];
 const trail=p.getByRole('region',{name:'The island trail'});
 const art=trail.getByRole('figure',{name:label+' illustration'});
 const img=art.getByRole('img');
 await img.waitFor();
 assert.equal(await img.getAttribute('src'),'/guide/coast-'+key+'-traveler-v3.webp');
 assert.deepEqual(await img.evaluate(async x=>{await x.decode();return [x.naturalWidth,x.naturalHeight];}),[960,640]);
 assert.equal(await art.locator('img').count(),1,'only the scene artwork is rendered');
 assert.equal(await trail.getByRole('group',{name:'Scene conversation'}).count(),0);
 assert.equal(await trail.locator('.ww-scene-bubble,.ww-face-motion,.ww-speech-leader').count(),0);
 assert.equal(await p.getByText(removedDialogue).count(),0,'dialogue is not relocated under the scene or hidden elsewhere');
 const [links,steps]=await Promise.all([trail.locator('.ww-journey-links a[href="'+target+'"]').boundingBox(),trail.locator('.ww-landing-steps').boundingBox()]);
 assert.ok(links&&steps&&links.y<steps.y);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}
for(const width of [320,390,768,1280])test('direct stations show clean artwork without dialogue or motion at '+width,async t=>{
 const p=await launch(t,width,'reduce');
 const nav=p.getByRole('navigation',{name:'Journey stops'});
 for(let i=0;i<stations.length;i++){
  const button=nav.getByRole('button',{name:stations[i][0],exact:true});
  await button.click();await confirmScene(p,i);
  assert.equal(await button.getAttribute('aria-current'),'step');
 }
});
test('clicking a station walks along the map without extra playback controls',async t=>{
 const p=await launch(t,390);const trail=p.getByRole('region',{name:'The island trail'});
 const stops=trail.getByRole('navigation',{name:'Journey stops'}),status=trail.getByText('Walking to the next island…');
 await stops.getByRole('button',{name:'Weather',exact:true}).click();await status.waitFor();
 const walker=trail.locator('.ww-map-hiker');
 const before=await walker.boundingBox();
 await p.waitForTimeout(410);
 const after=await walker.boundingBox();
 assert.ok(before&&after&&(Math.abs(before.x-after.x)>1||Math.abs(before.y-after.y)>1),'the traveler moves along the map');
 await confirmScene(p,0);
 for(const label of ['Walk between stops','Jump to stops','Replay conversation'])assert.equal(await trail.getByRole('button',{name:label,exact:true}).count(),0);
 await stops.getByRole('button',{name:'My Trip',exact:true}).click();await status.waitFor();
 await confirmScene(p,3);
 assert.equal(await trail.locator('.ww-journey-story').getAttribute('data-phase'),'landed');
 assert.equal(await status.count(),0);
});

test('the new map traveler decodes with transparency and stays aligned with the island path in both directions',async t=>{
 const p=await launch(t,390);
 const trail=p.getByRole('region',{name:'The island trail'});
 const sprite=trail.locator('.ww-map-hiker>img');
 const file='/guide/traveler-map-v3.webp';
 assert.equal(await sprite.getAttribute('src'),file);
 const chart=trail.locator('.ww-trail-landscape');
 assert.equal(await chart.getAttribute('src'),'/guide/archipelago.webp');
 const dimensions=await chart.evaluate(async img=>{
  await img.decode();
  return {native:[img.naturalWidth,img.naturalHeight],rendered:img.clientWidth/img.clientHeight};
 });
 assert.deepEqual(dimensions.native,[1440,960]);
 assert.ok(Math.abs(dimensions.rendered-1.5)<.02);
 assert.equal(await trail.locator('.ww-coin-island-paint').getAttribute('src'),'/guide/coin-cove-island.webp');
 assert.equal(await trail.locator('.ww-trail-bridge').count(),0);
 const alpha=await sprite.evaluate(async img=>{
  await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
  return [[0,0],[canvas.width-1,0],[0,canvas.height-1],[canvas.width-1,canvas.height-1]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3]);
 });assert.deepEqual(alpha,[0,0,0,0]);
 const nav=trail.getByRole('navigation',{name:'Journey stops'});
 const walking=trail.getByText('Walking to the next island…',{exact:true});
 await nav.getByRole('button',{name:'Explore',exact:true}).click();
 await walking.waitFor();
 assert.equal(await trail.locator('.ww-hiker-stride image[href="'+file+'"]').count(),3);
 const aligned=await trail.evaluate(el=>{
  const walker=el.querySelector('.ww-map-hiker');
  const frames=walker.getAnimations()[0]?.effect.getKeyframes()??[];
  const route=Array.from(el.querySelectorAll('.ww-trail-chart polyline[stroke-dasharray]'),p=>p.getAttribute('points').split(' ')).flat().map(p=>p.split(',').map(Number));
  return frames.length>=3&&frames.every(frame=>route.some(([x,y])=>Math.abs(parseFloat(frame.left)*6-x)<.1&&Math.abs(parseFloat(frame.top)*4-y)<.1));
 });
 assert.ok(aligned,'the traveler uses the same coordinates as the original dotted routes');
 await confirmScene(p,1);
 await nav.getByRole('button',{name:'Weather',exact:true}).click();
 await walking.waitFor();
 await trail.locator('.ww-hiker-back').waitFor();
 await confirmScene(p,0);
});

test('keyboard focus follows the destination when an animated dock or pager control disappears',async t=>{
 const p=await launch(t,1200,'reduce');
 const trail=p.getByRole('region',{name:'The island trail'});
 const nav=trail.getByRole('navigation',{name:'Journey stops'});
 const expectFocused=async label=>assert.equal(await nav.getByRole('button',{name:label,exact:true}).evaluate(el=>el===document.activeElement),true);
 const start=trail.getByRole('button',{name:'Start the trail'});
 await start.focus();await p.keyboard.press('Enter');await confirmScene(p,0);await expectFocused('Weather');
 const next=trail.getByRole('button',{name:'Next stop'});
 await next.focus();await p.keyboard.press('Space');await confirmScene(p,1);await expectFocused('Explore');
 await p.reload();
 const cove=trail.getByRole('button',{name:'Open the Currency stop'});
 await cove.focus();await p.keyboard.press('Enter');await confirmScene(p,4);await expectFocused('Currency');
});

test('the traveler changes walking direction when the Currency bridge turns back toward My Trip',async t=>{
 const p=await launch(t,390);
 await p.emulateMedia({reducedMotion:'reduce'});
 const trail=p.getByRole('region',{name:'The island trail'}),nav=trail.getByRole('navigation',{name:'Journey stops'});
 await nav.getByRole('button',{name:'Currency',exact:true}).click();await confirmScene(p,4);
 await p.emulateMedia({reducedMotion:'no-preference'});
 await nav.getByRole('button',{name:'My Trip',exact:true}).click();
 const walker=trail.locator('.ww-hiker-stride');await walker.waitFor();
 const direction=await walker.evaluate(el=>el.getAnimations().flatMap(a=>a.effect.getKeyframes()).map(f=>f.transform));
 assert.equal(direction[0],'scaleX(-1)');
 assert.ok(direction.includes('scaleX(1)'),'the traveler turns to face the rising bridge after the fork');
 await confirmScene(p,3);
});
