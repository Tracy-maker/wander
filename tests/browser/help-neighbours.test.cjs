const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
const stations=[
 ['Weather','weather','/weather','The forecast says rain later.','I’ll bring a rain jacket.'],
 ['Explore','explore','/attractions','Looking for a café, Rita?','Yes, I’ll see what’s nearby on Explore.'],
 ['Events','events','/events','The night market’s on this weekend.','I’ll check the calendar for times.'],
 ['My Trip','trip','/trip','When are you visiting the lookout?','I’ve put it on Day 2 in My Trip.'],
 ['Currency','currency','/currency','Changing money for your trip?','I’ll compare rates and fees first.'],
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
 const dialogue=trail.getByRole('region',{name:'Scene conversation'});
 await img.waitFor();
 assert.equal(await img.getAttribute('src'),'/guide/coast-'+key+'-conversation.webp');
 assert.deepEqual(await img.evaluate(async x=>{await x.decode();return [x.naturalWidth,x.naturalHeight];}),[960,640]);
 assert.equal(await art.locator('img').count(),1,'the interaction is in the art, not in character overlays');
 await dialogue.getByText(question,{exact:true}).waitFor();
 await dialogue.getByText(answer,{exact:true}).waitFor();
 assert.equal(await dialogue.locator('p').count(),2);
 const [links,steps]=await Promise.all([trail.locator('.ww-journey-links a[href="'+target+'"]').boundingBox(),trail.locator('.ww-landing-steps').boundingBox()]);
 assert.ok(links&&steps&&links.y<steps.y);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}
for(const width of [320,390,768,1280])test('direct stations show the correct conversation without motion at '+width,async t=>{
 const p=await launch(t,width,'reduce');
 const nav=p.getByRole('navigation',{name:'Journey stops'});
 for(let i=0;i<stations.length;i++){
  const button=nav.getByRole('button',{name:stations[i][0],exact:true});
  await button.click();await confirmScene(p,i);
  assert.equal(await button.getAttribute('aria-current'),'step');
 }
});
test('the guided walk keeps both lines available when it arrives, and shortcuts remain immediate',async t=>{
 const p=await launch(t,390);const trail=p.getByRole('region',{name:'The island trail'});
 await trail.getByRole('button',{name:'Start the trail',exact:true}).click();await confirmScene(p,0);
 await trail.getByRole('button',{name:'Next stop',exact:true}).click();await confirmScene(p,1);
 await trail.getByRole('navigation',{name:'Journey stops'}).getByRole('button',{name:'My Trip',exact:true}).click();
 await confirmScene(p,3);
 await trail.getByRole('button',{name:'Go to Currency',exact:true}).click();await confirmScene(p,4);
 assert.equal(await trail.locator('.ww-journey-story').getAttribute('data-phase'),'landed');
});
