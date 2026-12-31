// Use the real five peer modules, including compatibility routes.
const role=(p,r,n)=>p.getByRole(r,{name:n,exact:true});
async function enterEditMode(page){
 const edit=role(page,'button','Edit itinerary'),done=role(page,'button','Done editing');
 await edit.or(done).waitFor();
 if(await edit.isVisible())await edit.click();
 await done.waitFor();
}
async function openMenu(page,name){
 if(name==='Manage dates'||name==='More options'){
  const overview=role(page,'link','Overview');
  if(await overview.getAttribute('aria-current')!=='page')await overview.click();
  await page.getByRole('region',{name:'Manage trip days'}).waitFor();return;
 }
 const tab=page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Itinerary',exact:true});if(await tab.isVisible()&&await tab.getAttribute('aria-current')!=='page')await openPlanPage(page,'Day');
 const summary=page.locator('summary[aria-label="'+(name==='More options'?'Manage dates':name)+'"]');
 await summary.waitFor();
 if(!await summary.evaluate(e=>e.parentElement.open))await summary.click();
}
async function openPlanPage(page,name){
 const nav=page.getByRole('navigation',{name:'Trip workspace'});
 if(name==='Map'){
  const routes=nav.getByRole('link',{name:'My Routes',exact:true});
  if(await routes.getAttribute('aria-current')!=='page')await routes.click();
  await page.getByRole('region',{name:"Map of this day's confirmed stops"}).waitFor();return;
 }
 if(name==='Settings'){
  if(await role(page,'heading','Plan settings').isVisible())return;
  await role(page,'link','Overview').click();
  const settings=role(page,'button','Trip settings');await settings.waitFor();if(!await settings.evaluate(e=>e.parentElement.open))await settings.click();return;
 }
 const main=nav.getByRole('link',{name:'My Itinerary',exact:true});
 if(await main.getAttribute('aria-current')!=='page')await main.click();
 const back=role(page,'link','← Back to itinerary');
 if(await back.isVisible()){
  if(name==='Find places'&&await role(page,'heading','Find places').isVisible())return;
  await back.click();
 }
 if(name==='Day'){await role(page,'region','Schedule').waitFor();return;}
 await openMenu(page,'Add stop');await role(page,'link','Favorites & Pip').click();
}
async function addStop(page){await openMenu(page,'Add stop');await role(page,'button','Enter a place manually').click();}
async function openStay(page,name){const overview=role(page,'link','Overview');if(await overview.getAttribute('aria-current')!=='page')await overview.click();await role(page,'button',name).click();}
async function openReview(page){const tab=page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'What If',exact:true});if(await tab.getAttribute('aria-current')!=='page')await tab.click();await role(page,'button','Check & replan').click();}
async function closeReview(page){const d=role(page,'dialog','Review or replan this day');if(await d.isVisible())await d.getByRole('button',{name:'Close',exact:true}).click();await openPlanPage(page,'Day');}
async function stopAction(page,title,action){await openPlanPage(page,'Day');const opt=page.getByLabel('Options for '+title,{exact:true});await opt.click();await page.getByRole('button',{name:action,exact:true}).click();}
async function chooseDay(page,value){const calendar=page.getByRole('button',{name:'Calendar',exact:true});if(!await calendar.evaluate(el=>el.parentElement.open))await calendar.click();await page.getByRole('combobox',{name:'Itinerary day'}).selectOption(value);}
async function stepDay(page,delta){const tabs=page.locator(".ww-trip-date-tab:visible");await tabs.first().waitFor();const arrow=role(page,"button",delta<0?"Previous day":"Next day");if(await arrow.isVisible()){await arrow.click();return;}const active=await tabs.evaluateAll(rows=>rows.findIndex(row=>row.getAttribute("aria-current")==="date"));if(active<0||active+delta<0||active+delta>=await tabs.count())throw Error("No adjacent itinerary day");await tabs.nth(active+delta).click();}
module.exports={stepDay,enterEditMode,chooseDay,openMenu,openPlanPage,addStop,openStay,openReview,closeReview,stopAction};
