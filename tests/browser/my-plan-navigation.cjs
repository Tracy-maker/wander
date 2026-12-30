// Use the real five peer modules, including compatibility routes.
const role=(p,r,n)=>p.getByRole(r,{name:n,exact:true});
async function openMenu(page,name){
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
  await role(page,'link','Trip settings').click();return;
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
async function openStay(page,name){if(!await role(page,'button',name).isVisible())await openMenu(page,'Add stop');await role(page,'button',name).click();}
async function openReview(page){const menu=page.locator('summary[aria-label="Manage dates"]');if(await menu.isVisible()&&await menu.evaluate(e=>e.parentElement.open))await menu.click();await role(page,'button','Check & replan').click();}
async function closeReview(page){const d=role(page,'dialog','Review or replan this day');if(await d.isVisible())await d.getByRole('button',{name:'Close',exact:true}).click();}
async function stopAction(page,title,action){const opt=page.getByLabel('Options for '+title,{exact:true});await opt.click();await page.getByRole('button',{name:action,exact:true}).click();}
async function chooseDay(page,value){const calendar=page.getByRole('button',{name:'Calendar',exact:true});if(!await calendar.evaluate(el=>el.parentElement.open))await calendar.click();await page.getByRole('combobox',{name:'Itinerary day'}).selectOption(value);}
module.exports={chooseDay,openMenu,openPlanPage,addStop,openStay,openReview,closeReview,stopAction};
