// Layout assertions must exercise the normal saved-trip route surface rather
// than the intentionally offline public example. No customer or cloud records.
async function seedRouteLayoutFixture(page){
 await page.addInitScript(()=>{
  const startDate=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{
   id:'route-layout-fixture',name:'Melbourne trip layout fixture',destination:'Melbourne, Australia',currency:'AUD',budget:180,startDate,days:[
    {items:[
     {time:'09:30',category:'Culture',title:'Federation Square',estimate:null,place:{id:'layout-fed-square',name:'Federation Square',latitude:-37.8179,longitude:144.9691}},
     {time:'11:00',category:'Culture',title:'National Gallery of Victoria',estimate:null,place:{id:'layout-ngv',name:'National Gallery of Victoria',latitude:-37.8226,longitude:144.9691}},
     {time:'13:00',category:'Food',title:'Lunch in central Melbourne',estimate:25},
    ]},{items:[]},{items:[]}
   ]
  }]));
 });
}
module.exports={seedRouteLayoutFixture};
