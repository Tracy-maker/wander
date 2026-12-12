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
 await page.getByRole('contentinfo').getByRole('link',{name:'Privacy & your data',exact:true}).click();
 await page.waitForURL('**/privacy');
 await page.getByRole('heading',{name:'Privacy & your data',exact:true}).waitFor();
 await page.getByText(/Signing in does not upload your trips or spending/).waitFor();
 await page.getByText(/We don’t include Pip chats, passwords, your live location/).waitFor();
 await page.getByRole('heading',{name:'How do I remove a copy?'}).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});
