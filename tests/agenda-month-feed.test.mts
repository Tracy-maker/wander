import assert from 'node:assert/strict';
import test from 'node:test';
import {agendaFeedForMonth,failAgendaFeed,normalizeAgendaFeed,startAgendaFeed} from '../src/utils/agendaMonthFeed.ts';
import type {EventFeed} from '../src/utils/eventCities.mjs';

const first='2026-12-01',last='2026-12-31',next='2027-01-01';
const upcoming={id:'winter-market',title:'Winter market',start:'2026-12-20',end:'2027-01-05'};
const ongoing={id:'festival',title:'Festival',start:'2026-11-29',end:first};
const repeat={...upcoming,start:'2026-12-21'};
const feed=(extra:Partial<EventFeed>={})=>normalizeAgendaFeed({events:[],...extra},first,last);

test('retains overlapping and recurring listings; drops invalid rows and exact occurrences',()=>{
 const data={events:[upcoming,ongoing,upcoming,repeat,
  {...upcoming,id:'bad-end',end:'2026-12-10'},{...upcoming,id:'invalid',title:' '},
  {...upcoming,id:'outside',start:'2027-01-01'},null],sources:['Ticket Fairy',' ',null]};
 const normalized=normalizeAgendaFeed(data as unknown as EventFeed,first,last);
 assert.deepEqual(normalized.events,[upcoming,ongoing,repeat]);
 assert.deepEqual(normalized.sources,['Ticket Fairy']);
 assert.equal(normalized.partial,true);
});

test('preserves prior evidence during a same-month retry, never between months',()=>{
 const previous=feed({coverage:'single-source',sources:['Ticket Fairy']});
 const refreshing=startAgendaFeed(previous,first);
 assert.deepEqual(refreshing,{...previous,refreshing:true,retryFailed:false});
 assert.deepEqual(failAgendaFeed(refreshing,first),{...previous,refreshing:false,retryFailed:true});
 const pending={range:next,loading:true,events:[],error:false};
 assert.equal(agendaFeedForMonth(previous,first),previous);
 assert.deepEqual(agendaFeedForMonth(previous,next),pending);
 assert.deepEqual(startAgendaFeed(previous,next),pending);
 assert.deepEqual(failAgendaFeed(previous,next),{...pending,loading:false,error:true});
 assert.deepEqual(failAgendaFeed(feed(),first),{range:first,loading:false,events:[],error:true});
});

test('preserves different listed sessions under a reused ID and range',()=>{
 const sessionA={...upcoming,listedDates:['2026-12-20','2026-12-22']};
 const sessionB={...upcoming,listedDates:['2026-12-21']};
 const duplicate={...sessionA,listedDates:['2026-12-22','2026-12-20']};
 assert.deepEqual(normalizeAgendaFeed({events:[sessionA,sessionB,duplicate]},first,last).events,[sessionA,sessionB]);
});
