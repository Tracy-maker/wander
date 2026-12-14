const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required.');

test('Agenda is the global tool name, including the Quick Start traveler',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:1280,height:820},reducedMotion:'reduce'});
 await p.route('**/*',r=>new URL(r.request().url()).origin!==new URL(base).origin?r.abort():r.continue());
 await p.goto(base+'/help');
 const nav=p.locator('#ww-primary-navigation');
 await nav.getByRole('link',{name:'Agenda',exact:true}).waitFor();
 assert.equal(await nav.getByRole('link',{name:'Events',exact:true}).count(),0);
 const stop=p.getByRole('button',{name:'Agenda',exact:true});
 await stop.first().click();
 await p.getByRole('figure',{name:'Agenda illustration'}).waitFor();
 assert.equal(await p.getByRole('link',{name:'Open Agenda',exact:true}).first().getAttribute('href'),'/events');
 await nav.getByRole('link',{name:'Agenda',exact:true}).click();
 await p.getByRole('heading',{name:'Make a day of it.',exact:true}).waitFor();
 await p.getByText('YOUR TRAVEL CALENDAR',{exact:true}).waitFor();
 await p.getByText('Find local events and check public holidays at your destination.',{exact:true}).waitFor();
 assert.equal(new URL(p.url()).pathname,'/events');
 assert.equal(await p.title(),'Agenda | WanderWhiz');
 assert.equal(await p.getByText('Your favorite city',{exact:true}).count(),0);
});
