import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMissingTimes,missingTimeEntryIds,replannableTimeEntryIds,proposeItineraryTimes,suggestItineraryTimeDraft,suggestInitialItineraryDay,undoMissingTimes} from '../src/utils/itineraryTimeEntry.ts';
import {dayTimeSlot} from '../src/utils/tripClockTime.ts';
import type {SavedItinerary,EditableActivity} from '../src/utils/pipItinerary.ts';
const item=(id:string,time='',category='Sightseeing'):EditableActivity=>({id,title:id,time,category,estimate:null});
const plan:SavedItinerary={id:'p',name:'Nine stops',destination:'Melbourne, Australia',startDate:'2027-04-01',accommodation:'',transport:'Walk',currency:'AUD',budget:0,
 days:[{id:'d',day:1,items:[item('first','09:00–09:30'),item('blank1'),item('point','11:00'),item('blank2'),item('booked','','Reservation'),item('fixed','14:00–15:00','Event'),item('blank3'),item('blank4'),item('last','19:30–20:00')]}]};
const scope={life:{stage:'planning' as const,visits:[],reviewedDates:[]},context:{dayId:'d',localToday:'2027-03-30',localMinute:600,lockedIds:[],movableIds:[]},expenses:[]};
test('local Pip estimates preserve all nine activities, completed clocks and protected bookings; draft itself never writes',()=>{
 const before=structuredClone(plan);
 const edits=proposeItineraryTimes(plan,scope,540);
 assert.ok(Object.keys(edits).length>0);
 assert.ok(Object.keys(edits).every(id=>missingTimeEntryIds(plan,scope).includes(id)));
 assert.equal(Object.hasOwn(edits,'booked'),false);assert.equal(Object.hasOwn(edits,'point'),false);
 assert.deepEqual(plan,before);
 const rows=Object.entries(edits).map(([id,time])=>({stop:plan.days[0].items.find(i=>i.id===id)!,time}));
 const {days,undo}=applyMissingTimes(plan,scope,plan.days[0],plan.startDate,rows);
 assert.equal(days[0].items.length,9);
 assert.deepEqual(days[0].items.map(i=>i.id),plan.days[0].items.map(i=>i.id));
 assert.deepEqual(days[0].items.find(i=>i.id==='point'),plan.days[0].items[2]);
 assert.deepEqual(days[0].items.find(i=>i.id==='booked'),plan.days[0].items[4]);
 assert.deepEqual(undoMissingTimes({...plan,days},scope,undo),plan.days);
 assert.deepEqual(plan,before);
});
test('manual time edit accepts start-only, excludes stale snapshots and cannot overwrite a protected or filled stop',()=>{
 const stop=plan.days[0].items[1];
 const result=applyMissingTimes(plan,scope,plan.days[0],plan.startDate,[{stop,time:'10:00'}]);
 assert.equal(result.days[0].items[1].time,'10:00');
 assert.throws(()=>applyMissingTimes(plan,scope,plan.days[0],plan.startDate,[{stop:plan.days[0].items[4],time:'11:15'}]),/protected/);
 assert.throws(()=>applyMissingTimes({...plan,days:result.days},scope,plan.days[0],plan.startDate,[{stop,time:'10:15'}]),/changed/);
 assert.throws(()=>undoMissingTimes({...plan,days:result.days},{...scope,context:{...scope.context,lockedIds:[stop.id]}},result.undo),/changed/);
});
test('explicit draft start and manual rows are respected; no travel provider is needed',()=>{
 const edits=proposeItineraryTimes(plan,scope,14*60,{blank3:'15:30–17:00'});
 for(const [id,time] of Object.entries(edits)){
  assert.notEqual(id,'blank3');const slot=dayTimeSlot(time)!;
  assert.ok(slot.from>=14*60);
  assert.ok(slot.until<=15*60+30||slot.from>=17*60);
 }
 const none=proposeItineraryTimes(plan,{...scope,life:{...scope.life,stage:'finished'}},540);
 assert.deepEqual(none,{});
});

test('Paris nine-stop draft avoids a late-night sightseeing slot and flags a distant theme park without inventing hours',()=>{
 const withPin=(id:string,time:string,category:string,lat:number,lng:number)=>({...item(id,time,category),place:{id,name:id,latitude:lat,longitude:lng}});
 const paris:SavedItinerary={...plan,destination:'Paris, France',days:[{id:'d',day:1,items:[
  withPin('7th arrondissement','10:30','Sightseeing',48.85,2.35),
  withPin('Lunch','12:30–13:30','Food',48.85,2.34),
  withPin('Louvre','','Museum',48.86,2.337),
  withPin('Sainte-Chapelle','','Sightseeing',48.855,2.345),
  withPin('Panthéon','','Sightseeing',48.846,2.346),
  withPin('Booked dinner','18:00–19:00','Reservation',48.86,2.33),
  withPin('Les Invalides','','Sightseeing',48.855,2.312),
  withPin('Disney Adventure World','','Sightseeing',48.872,2.775),
  withPin('Jardin des Tuileries','','Sightseeing',48.863,2.327)
 ]}]};
 const before=structuredClone(paris);
 const draft=suggestItineraryTimeDraft(paris,scope,540,{},{
  // Synthetic sourced window fixture, not a factual claim about the Louvre.
  hours:{Louvre:{opens:'09:00',closes:'17:00',url:'https://example.com/checked-hours'}}
 });
 assert.equal(draft.order.length,9);
 assert.deepEqual(draft.order.filter(id=>['7th arrondissement','Lunch','Booked dinner'].includes(id)),['7th arrondissement','Lunch','Booked dinner']);
 assert.ok(draft.times.Louvre);
 assert.ok(dayTimeSlot(draft.times.Louvre)!.from>=13*60+50);
 if(draft.times['Sainte-Chapelle'])assert.ok(dayTimeSlot(draft.times['Sainte-Chapelle'])!.from-dayTimeSlot(draft.times.Louvre)!.until>=20);
 assert.match(draft.notes.join(' '),/20-minute planning buffer.*not an actual travel estimate/);
 assert.equal(draft.hours.Louvre.closes,'17:00');
 if(draft.times['Les Invalides'])assert.ok(dayTimeSlot(draft.times['Les Invalides'])!.until<=18*60);
 assert.equal(draft.times['Disney Adventure World'],undefined);
 assert.match(draft.unplaced.find(i=>i.id==='Disney Adventure World')?.reason??'',/theme park.*another day/);
 if(!draft.times['Les Invalides'])assert.match(draft.unplaced.find(i=>i.id==='Les Invalides')?.reason??'',/another day/);
 assert.ok(Object.values(draft.times).every(time=>dayTimeSlot(time)!.until<=18*60));
 assert.deepEqual(paris,before);
});
test('actual sourced closing window can swap only contiguous untimed flexible rows; confirmation and undo preserve anchors',()=>{
 const p:SavedItinerary={...plan,days:[{id:'d',day:1,items:[
  item('start','09:00–09:30'),item('later museum','','Museum'),item('early gallery','','Gallery'),item('fixed dinner','14:00–15:00','Reservation')
 ]}]};
 const d=suggestItineraryTimeDraft(p,scope,540,{},{
  hours:{'early gallery':{opens:'09:00',closes:'11:30',url:'https://example.com/closing-window'}}
 });
 assert.deepEqual(d.order,['start','early gallery','later museum','fixed dinner']);
 assert.ok(d.times['early gallery']&&d.times['later museum']);
 assert.ok(dayTimeSlot(d.times['early gallery'])!.until<=11*60+30);
 assert.equal(d.hours['early gallery'].closes,'11:30');
 assert.deepEqual(d.travelBefore['early gallery'],{kind:'buffer',minutes:20});
 const rows=Object.entries(d.times).map(([id,time])=>({stop:p.days[0].items.find(i=>i.id===id)!,time}));
 const normal=applyMissingTimes(p,scope,p.days[0],p.startDate,rows);
 assert.deepEqual(normal.days[0].items.map(i=>i.id),p.days[0].items.map(i=>i.id));
 const changed=applyMissingTimes(p,scope,p.days[0],p.startDate,rows,d.order);
 assert.deepEqual(changed.days[0].items.map(i=>i.id),d.order);
 assert.deepEqual(changed.days[0].items[0],p.days[0].items[0]);
 assert.deepEqual(changed.days[0].items[3],p.days[0].items[3]);
 assert.deepEqual(undoMissingTimes({...p,days:changed.days},scope,changed.undo),p.days);
 assert.throws(()=>applyMissingTimes(p,scope,p.days[0],p.startDate,rows,['fixed dinner','early gallery','later museum','start']),/timed or protected/);
});
test('only complete cached route evidence can justify an adjacent swap; no route evidence keeps order',()=>{
 const p:SavedItinerary={...plan,days:[{id:'d',day:1,items:[item('start','09:00–09:30'),item('a'),item('b'),item('finish','14:00–15:00','Reservation')]}]};
 const original=suggestItineraryTimeDraft(p,scope,540);
 assert.deepEqual(original.order,['start','a','b','finish']);
 assert.deepEqual(original.travelBefore,{a:{kind:'buffer',minutes:20},b:{kind:'buffer',minutes:20}});
 const links:Record<string,number>={'start-a':30,'a-b':20,'b-finish':30,'start-b':5,'b-a':10,'a-finish':5};
 const changed=suggestItineraryTimeDraft(p,scope,540,{},{routeMinutes:(a,b)=>links[a.id+'-'+b.id]});
 assert.deepEqual(changed.order,['start','b','a','finish']);
 assert.deepEqual(changed.travelBefore,{b:{kind:'checked',minutes:5},a:{kind:'checked',minutes:10}});
 assert.match(changed.notes.join(' '),/checked walking connections/);
});

test('exact appended-blank Paris structure uses earlier gaps without moving booked clocks or deleting the distant park',()=>{
 const pinned=(title:string,time:string,category:string,latitude:number,longitude:number):EditableActivity=>({...item(title,time,category),place:{id:title,name:title,latitude,longitude}});
 const p:SavedItinerary={...plan,destination:'Paris, France',days:[{id:'d',day:1,items:[
  pinned('7th arrondissement','10:30','Sightseeing',48.85,2.35),
  pinned('Restaurant de la Cordonnerie','12:30','Food',48.85,2.344),
  pinned('Restaurant Guy Savoy','18:30','Reservation',48.86,2.337),
  pinned('Louvre','','Museum',48.86,2.3376),
  pinned('Sainte-Chapelle','','Sightseeing',48.8554,2.345),
  pinned('Panthéon','','Sightseeing',48.8462,2.346),
  pinned('Arc de Triomphe','','Sightseeing',48.8738,2.295),
  pinned('Les Invalides','','Sightseeing',48.855,2.312),
  pinned('Disney Adventure World','','Sightseeing',48.872,2.775)
 ]}]};
 const before=structuredClone(p),d=suggestItineraryTimeDraft(p,scope,540);
 assert.ok(Object.keys(d.times).length>=2,'must use daytime gaps rather than defer every appended visit');
 assert.ok(Object.values(d.times).every(time=>dayTimeSlot(time)!.until<=18*60));
 assert.equal(d.times['Disney Adventure World'],undefined);
 assert.equal(d.travelBefore['Disney Adventure World'],undefined);
 assert.match(d.unplaced.find(i=>i.id==='Disney Adventure World')?.reason??'',/theme park|another day/);
 const anchors=p.days[0].items.slice(0,3).map(i=>i.id);
 assert.deepEqual(d.order.filter(id=>anchors.includes(id)),anchors);
 assert.equal(new Set(d.order).size,9);
 assert.ok(d.order.findIndex(id=>id==='Restaurant Guy Savoy')>2);
 assert.match(d.notes.join(' '),/Open daytime gaps/);
 const rows=Object.entries(d.times).map(([id,time])=>({stop:p.days[0].items.find(i=>i.id===id)!,time}));
 const change=applyMissingTimes(p,scope,p.days[0],p.startDate,rows,d.order);
 assert.deepEqual(change.days[0].items.filter(i=>anchors.includes(i.id)),p.days[0].items.slice(0,3));
 assert.equal(change.days[0].items.find(i=>i.id==='Disney Adventure World')?.time,'');
 assert.deepEqual(undoMissingTimes({...p,days:change.days},scope,change.undo),p.days);
 assert.deepEqual(p,before);
});

test('saved bad times can only be repaired after an explicit future flexible selection; confirmed clearing preserves the stop and undo',()=>{
 const p:SavedItinerary={...plan,days:[{id:'d',day:1,items:[
  item('7th arrondissement','10:30'),item('Lunch','12:30–13:30','Food'),item('booked dinner','18:30–19:30','Reservation'),
  item('Les Invalides','22:30–23:15'),item('Disney Adventure World','23:15–23:45'),item('unselected','21:00–21:30')
 ]}]};
 const before=structuredClone(p),eligible=replannableTimeEntryIds(p,scope);
 assert.ok(eligible.includes('Les Invalides')&&eligible.includes('Disney Adventure World'));
 assert.ok(!eligible.includes('booked dinner'));
 assert.deepEqual(replannableTimeEntryIds(p,{...scope,context:{...scope.context,localToday:p.startDate}}),[]);
 assert.throws(()=>suggestItineraryTimeDraft(p,scope,540,{},{},['booked dinner']),/protected/);
 const untouched=suggestItineraryTimeDraft(p,scope,540);
 assert.equal(untouched.times['Les Invalides'],undefined);assert.deepEqual(untouched.clearIds,[]);
 const selected=['Les Invalides','Disney Adventure World'];
 const draft=suggestItineraryTimeDraft(p,scope,540,{},{},selected);
 assert.ok(draft.times['Les Invalides']);
 assert.ok(dayTimeSlot(draft.times['Les Invalides'])!.until<=18*60);
 assert.equal(draft.times['Disney Adventure World'],undefined);
 assert.deepEqual(draft.clearIds,['Disney Adventure World']);
 assert.deepEqual(p,before);
 const rows=Object.entries(draft.times).map(([id,time])=>({stop:p.days[0].items.find(i=>i.id===id)!,time}));
 assert.throws(()=>applyMissingTimes(p,scope,p.days[0],p.startDate,rows),/already timed/);
 assert.throws(()=>applyMissingTimes(p,scope,p.days[0],p.startDate,rows,undefined,selected,['booked dinner']),/selected/);
 const noClear=applyMissingTimes(p,scope,p.days[0],p.startDate,rows,undefined,selected);
 assert.equal(noClear.days[0].items.find(i=>i.id==='Disney Adventure World')?.time,'23:15–23:45');
 const applied=applyMissingTimes(p,scope,p.days[0],p.startDate,rows,draft.order,selected,draft.clearIds);
 const items=applied.days[0].items;
 assert.equal(items.length,p.days[0].items.length);
 assert.equal(items.find(i=>i.id==='Disney Adventure World')?.time,'');
 assert.deepEqual(items.find(i=>i.id==='booked dinner'),p.days[0].items[2]);
 assert.deepEqual(items.find(i=>i.id==='unselected'),p.days[0].items[5]);
 assert.throws(()=>applyMissingTimes({...p,days:applied.days},scope,p.days[0],p.startDate,rows,draft.order,selected,draft.clearIds),/changed/);
 assert.deepEqual(undoMissingTimes({...p,days:applied.days},scope,applied.undo),p.days);
});

test('a sourced opening window too short for a full museum visit stays unplaced rather than inventing hours',()=>{
 const p:SavedItinerary={...plan,days:[{id:'d',day:1,items:[
  item('Start','09:00–09:30'),item('Museum','','Museum'),item('Booked visit','14:00–15:00','Reservation')
 ]}]};
 const draft=suggestItineraryTimeDraft(p,scope,540,{},{
  hours:{Museum:{opens:'10:00',closes:'10:30',url:'https://example.com/fixture-hours'}}
 });
 assert.equal(draft.times.Museum,undefined);
 assert.equal(draft.travelBefore.Museum,undefined);
 assert.equal(draft.hours.Museum.closes,'10:30');
 assert.match(draft.unplaced.find(i=>i.id==='Museum')?.reason??'',/No full visit fits the sourced opening window/);
 assert.deepEqual(draft.order,p.days[0].items.map(i=>i.id));
});

test('initial machine-time review shares conservative scheduling without changing manual, protected or intentionally blank rows',()=>{
 const p:SavedItinerary={...plan,days:[{id:'d',day:1,items:[
  item('manual breakfast','09:00–10:00','Food'),
  item('machine museum','22:30–23:15','Museum'),
  item('manual intentionally blank'),
  item('Protected event','18:30–19:30','Reservation'),
  item('Disney Adventure World','23:15–23:45')
 ]}]};
 const before=structuredClone(p);
 const d=suggestInitialItineraryDay(p,'d',['machine museum','Disney Adventure World','Protected event'],{
  start:540,localToday:'2027-03-30',city:null
 });
 assert.ok(d.times['machine museum']);
 assert.ok(dayTimeSlot(d.times['machine museum'])!.until<=18*60);
 assert.equal(d.times['manual intentionally blank'],undefined);
 assert.equal(d.times['manual breakfast'],undefined);
 assert.equal(d.times['Protected event'],undefined);
 assert.deepEqual(d.clearIds,['Disney Adventure World']);
 assert.deepEqual(p,before);
});
test('unsaved same-day draft can fill future machine blanks, but saved current-day unknown clocks remain protected',()=>{
 const p:SavedItinerary={...plan,days:[{id:'d',day:1,items:[item('Machine museum','','Museum'),item('Manual blank')]}]};
 const d=suggestInitialItineraryDay(p,'d',['Machine museum'],{start:540,localToday:p.startDate,localMinute:600,city:null});
 assert.ok(dayTimeSlot(d.times['Machine museum'])!.from>=601);
 assert.equal(d.times['Manual blank'],undefined);
 const saved=suggestItineraryTimeDraft(p,{...scope,context:{...scope.context,localToday:p.startDate,localMinute:600}},540);
 assert.deepEqual(saved.times,{});
});
