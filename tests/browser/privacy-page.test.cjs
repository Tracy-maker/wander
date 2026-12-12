const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

test('footer privacy notice explains backup and removal without sign-in',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:360,height:850}});
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.goto(base);
 const footer=page.getByRole('contentinfo');
 assert.equal(await page.getByRole('button',{name:'Meet your travel buddy',exact:true}).count(),0);
 await page.getByRole('button',{name:'Ask Pip',exact:true}).waitFor();
 assert.equal(await footer.locator('a[href$="/issues"]').count(),0);
 await footer.getByRole('link',{name:'Report a security issue',exact:true}).waitFor();
 await footer.getByRole('link',{name:'Data Privacy Notice',exact:true}).click();
 await page.waitForURL('**/privacy');
 await page.getByRole('heading',{name:'Data Privacy Notice',exact:true}).waitFor();
 await page.getByText(/Signing in does not upload your trips or spending/).waitFor();
 await page.getByText(/We don’t include Pip chats, passwords, your live location/).waitFor();
 await page.getByRole('heading',{name:'How do I remove a copy?'}).waitFor();
 await page.getByRole('heading',{name:'What stays on this device?'}).waitFor();
 await page.getByRole('heading',{name:'What goes online?'}).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
