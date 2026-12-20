import {test} from 'node:test';
import assert from 'node:assert/strict';
import {suggestTimes,timeIssues,withDraftTimes} from '../src/utils/whatIfTimeDraft.ts';
import type {SavedItinerary} from '../src/utils/pipItinerary.ts';
import type {WalkLookup} from '../src/utils/walkLessSimulation.ts';

const plan={id:'trip',startDate:'2028-04-28',transport:'walk',days:[{id:'day',items:[
 {id:'a',title:'Gallery',category:'Gallery',time:'',place:{latitude:-31.95,longitude:115.86}},
 {id:'b',title:'Coffee',category:'Cafe',time:'',place:{latitude:-31.90,longitude:115.86}},
 {id:'c',title:'Booked tour',category:'Reservation',time:'13:30–14:00',place:{latitude:-31.94,longitude:115.89}}
]}]} as SavedItinerary;
const life={stage:'planning',visits:[],reviewedDates:[]} as const;
const context={dayId:'day',localToday:'2028-04-27',movableIds:['a','b'],lockedIds:['c']};
const signal=new AbortController().signal;
const scope={...life,visits:[],reviewedDates:[]};
test('suggests type-based visits and allows the verified walk, not a straight line',async()=>{
 const calls:unknown[]=[];
 const lookup:WalkLookup=async request=>{calls.push(request);return {metres:500,seconds:601,source:'verified fixture'};};
 const draft=await suggestTimes(plan,scope,context,540,{},lookup,signal);
 assert.deepEqual(draft,{edits:{a:'09:00–10:30',b:'10:41–11:11'},issues:[]});
 assert.equal(calls.length,2);
 assert.deepEqual(timeIssues(withDraftTimes(plan,'day',draft.edits).days[0].items),[]);
 assert.equal(plan.days[0].items[0].time,'');
 assert.deepEqual(withDraftTimes(plan,'day',draft.edits).days[0].items[2],plan.days[0].items[2]);
});
test('names a failed walk and does not invent transfer times',async()=>{
 const result=await suggestTimes(plan,scope,context,540,{},async()=>null,signal);
 assert.deepEqual(result.edits,{a:'09:00–10:30'});
 assert.match(result.issues[0],/Gallery → Coffee: no verified walk/);
});
test('does not guess whether an unscheduled same-day stop already happened',async()=>{
 const result=await suggestTimes(plan,scope,{...context,localToday:plan.startDate,localMinute:520},570,{},async()=>null,signal);
 assert.deepEqual(result.edits,{});
 assert.match(result.issues[0],/Gallery:.*protected stop/);
});
