import {localDate,validateEditableItinerary,type SavedItinerary} from './pipItinerary.mjs';
import type {Expense} from './tripPlan.mjs';

// The public example is an isolated, in-memory teaching aid. Existing pins
// come from the Melbourne sample; additional coordinates are public venue
// locations (not checked access/road entrances):
// City visitor map: https://www.visitmelbourne.com/-/media/pdfs/ovg/winter-2026/ovg-winter-2026-issuu.pdf
// State Library: https://www.geonames.org/12557098/state-library-victoria.html
// Flinders St: https://www.auspano.com/public/vic-melb-flinders-st-station.html
// Birrarung Marr: https://en.wikipedia.org/wiki/Birrarung_Marr%2C_Melbourne
// Town Hall: https://en.wikipedia.org/wiki/Melbourne_Town_Hall
// St Paul's: https://mapcarta.com/37625698
// All times, prices, example payments and memory notes are fictional.
const pin=(id:string,name:string,latitude:number,longitude:number)=>({id:'sample-'+id,name,latitude,longitude});
export const sampleMelbourneDestination='Melbourne, Australia';
export function makeMelbourneSample(weekExample=false):SavedItinerary{
 const sample={...validateEditableItinerary({
  name:'Melbourne trip example',destination:sampleMelbourneDestination,
  currency:'AUD',budget:180,startDate:localDate(),accommodation:'Central Melbourne (sample)',transport:'Walking (sample)',
  days:[
   {day:1,items:[
    {id:'sample-visit-fed',time:'09:30–10:10',category:'Outdoor',title:'Federation Square',estimate:null,place:pin('fed-square','Federation Square',-37.8179,144.9691)},
    {id:'sample-visit-ngv',time:'11:00–12:15',category:'Museum',title:'National Gallery of Victoria',estimate:null,place:pin('ngv','National Gallery of Victoria',-37.8226,144.9691)},
    {id:'sample-lunch',time:'13:00–13:45',category:'Food',title:'Lunch in central Melbourne',estimate:25},
    {id:'sample-visit-birrarung',time:'14:00–14:25',category:'Park',title:'Birrarung Marr',estimate:null,place:pin('birrarung','Birrarung Marr',-37.81833,144.97250)},
    {id:'sample-visit-flinders',time:'14:45–15:00',category:'Explore',title:'Flinders Street Station',estimate:null,place:pin('flinders','Flinders Street Station',-37.81795,144.96702)},
    {id:'sample-visit-cathedral',time:'15:20–15:45',category:'Culture',title:"St Paul's Cathedral",estimate:null,place:pin('cathedral',"St Paul's Cathedral",-37.8168,144.96764)},
    {id:'sample-visit-townhall',time:'16:00–16:20',category:'Culture',title:'Melbourne Town Hall',estimate:null,place:pin('townhall','Melbourne Town Hall',-37.815145,144.966777)},
    {id:'sample-visit-library',time:'17:00–17:45',category:'Library',title:'State Library Victoria',estimate:null,place:pin('library','State Library Victoria',-37.80980,144.96500)},
    {id:'sample-evening',time:'18:30–19:15',category:'Explore',title:'Optional evening activity (sample)',estimate:30,optionalUnpaidEstimateCurrency:'AUD'},
   ]},
   {day:2,items:[
    {id:'sample-visit-rbg',time:'10:00–11:30',category:'Nature',title:'Royal Botanic Gardens Melbourne',estimate:null,place:pin('rbg','Royal Botanic Gardens Melbourne',-37.8304,144.9796)},
    {id:'sample-visit-st-kilda',time:'15:00–16:00',category:'Explore',title:'St Kilda Pier',estimate:null,place:pin('st-kilda','St Kilda Pier',-37.8637,144.9696)},
   ]},
   {day:3,items:[
    {id:'sample-visit-museum',time:'10:00–11:30',category:'Culture',title:'Melbourne Museum',estimate:null,place:pin('museum','Melbourne Museum',-37.8033,144.9717)},
    {id:'sample-visit-zoo',time:'14:00–16:00',category:'Nature',title:'Melbourne Zoo',estimate:null,place:pin('zoo','Melbourne Zoo',-37.7844,144.9515)},
   ]},
  ],
 }),id:'preview'};
 // Opt-in design preview on the existing sample route; no additional
 // locations or prices are invented, and no real trip records are saved.
 if(!weekExample)return sample;
 return {...validateEditableItinerary({...sample,days:[
  ...sample.days.map((day,index)=>index===0?{...day,items:day.items.map((item,i)=>[3,5,8].includes(i)?{...item,time:''}:item)}:day),
  ...Array.from({length:4},(_,i)=>({id:'sample-open-day-'+i,day:i+4,items:[]})),
 ]}),id:'preview'};
}
export function samplePayments(plan:SavedItinerary):Expense[]{
 return [
  {id:'sample-coffee-payment',name:'Coffee (example)',day:plan.startDate,amount:550,category:'Food',currency:'AUD',itineraryId:'preview'},
  {id:'sample-transport-payment',name:'Transport (example)',day:plan.startDate,amount:1200,category:'Transport',currency:'AUD',itineraryId:'preview'},
  {id:'sample-lunch-payment',name:'Lunch (example)',day:plan.startDate,amount:2450,category:'Food',currency:'AUD',itineraryId:'preview'},
 ];
}
