const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
for(const width of [390,1280]){
 test('Traveler picker shows only numbers and uses the same type as Days at '+width,async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600});
  page.setDefaultTimeout(8000);
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
  await page.goto(base+'/trip#trip-starter');
  const form=page.getByRole('form',{name:'Create a starter itinerary'});
  await form.getByText('Optional trip details',{exact:true}).click();
  const select=form.getByRole('combobox',{name:'Travelers (optional)'});
  await select.waitFor();
  assert.deepEqual(await select.getByRole('option').allTextContents(),['1','2','3','4','5','6']);
  assert.equal(await select.inputValue(),'1');
  const type=el=>{const s=getComputedStyle(el);return [s.fontSize,s.fontFamily,s.fontWeight];};
  assert.deepEqual(await select.evaluate(type),await form.getByRole('spinbutton',{name:'Days',exact:true}).evaluate(type));
  for(const n of ['6','3','1']){
   await select.selectOption(n);
   assert.equal(await select.locator('option:checked').textContent(),n);
  }
 });
}
