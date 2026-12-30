// Navigate the redesigned workspace through the same visible controls as a traveler.
const role=(p,r,n)=>p.getByRole(r,{name:n,exact:true});
async function openMenu(page, name){
 const summary=page.locator('summary[aria-label="'+name+'"]');
 await summary.waitFor();
 if(!await summary.evaluate(e=>e.parentElement.open))await summary.click();
}
async function openPlanPage(page,name){
 const main=page.getByRole('navigation',{name:'Trip workspace'}).getByRole('link',{name:'My Plan',exact:true});
 await main.waitFor();
 if(await main.getAttribute('aria-current')!=='page')await main.click();
 const back=role(page,'link','← Back to itinerary');
 if(await back.isVisible()){
  if(name==='Settings'&&await role(page,'heading','Plan settings').isVisible())return;
  if(name==='Find places'&&await role(page,'heading','Find places').isVisible())return;
  await back.click();
 }
 if(name==='Map'||name==='Day'){
  const link=page.getByRole('navigation',{name:'Day view'}).getByRole('link',{name:name==='Day'?'Itinerary':'Map',exact:true});
  if(await link.isVisible()&&await link.getAttribute('aria-current')!=='page')await link.click();
  // Desktop deliberately shows both panes; no secondary tab is necessary.
  await (name==='Map'?page.getByRole('region',{name:"Map of this day's confirmed stops"}):role(page,'region','Schedule')).waitFor();
  return;
 }
 await openMenu(page,name==='Settings'?'More options':'Add stop');
 await role(page,'link',name==='Settings'?'Trip settings':'Saved places & Pip').click();
}
async function addStop(page){await openMenu(page,'Add stop');await role(page,'button','Enter a place manually').click();}
async function openStay(page,name){if(!await role(page,'button',name).isVisible())await openMenu(page,'Add stop');await role(page,'button',name).click();}
async function openReview(page){await openMenu(page,'More options');await role(page,'button','Review or replan this day').click();}
async function closeReview(page){const d=role(page,'dialog','Review or replan this day');if(await d.isVisible())await d.getByRole('button',{name:'Close',exact:true}).click();}
async function stopAction(page,title,action){const opt=page.getByLabel('Options for '+title,{exact:true});await opt.click();await page.getByRole('button',{name:action,exact:true}).click();}
module.exports={openMenu,openPlanPage,addStop,openStay,openReview,closeReview,stopAction};
