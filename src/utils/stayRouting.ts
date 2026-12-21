import {validDate} from './pipItinerary.mjs';
import {resolveStayDayEndpoint,validateStayDrafts} from './stayDraft.ts';
import type {OrderStop} from './routeOrder.ts';
export type StayDayChoice={start?:string|null;return?:string|null};
export type StayEndpoint=NonNullable<ReturnType<typeof resolveStayDayEndpoint>>;
export type StayDayAnchors={start:StayEndpoint|null;return:StayEndpoint|null;needsChoice:boolean;options:{start:{id:string;name:string}[];return:{id:string;name:string}[]}};
/** Undefined = automatic when a single calendar match exists; null = explicitly off. */
export function resolveStayDayAnchors(value:unknown,date:string,choice:StayDayChoice={}):StayDayAnchors{
 const result=validateStayDrafts(value);
 const stays=validDate(date)&&result.ok?result.stays:[];
 const options={start:[] as {id:string;name:string}[],return:[] as {id:string;name:string}[]};
 let needsChoice=false;
 const resolve=(direction:'start'|'return')=>{
  const selected=choice[direction];
  const eligible=stays.filter(s=>s.checkIn&&s.checkOut&&(direction==='start'?s.checkIn<date&&date<=s.checkOut:s.checkIn<=date&&date<s.checkOut));
  options[direction]=eligible.filter(s=>s.point).map(({id,name})=>({id,name}));
  if(selected===null)return null;
  if(selected===undefined&&eligible.length>1){needsChoice=true;return null;}
  const stayId=selected??eligible[0]?.id;
  const resolved=stayId?resolveStayDayEndpoint(stays,{stayId,date,direction}):null;
  if(selected!==undefined&&!resolved)needsChoice=true;
  return resolved;
 };
 const start=resolve('start'),end=resolve('return');
 return {start,return:end,needsChoice,options};
}
/** Use itinerary indices rather than array offsets so missing activity pins remain gaps. */
export function addStayRouteStops(stops:readonly OrderStop[],activityCount:number,anchors?:StayDayAnchors,activityIds:readonly string[]=stops.map(s=>s.id)){
 const start=anchors?.start,end=anchors?.return;
 if(!start&&!end)return {stops:[...stops],totalStops:activityCount,hotelIds:new Set<string>()};
 const hotelIds=new Set<string>();
 const taken=new Set(activityIds);
 const hotelStop=(p:StayEndpoint,direction:'start'|'return',index:number):OrderStop=>{
  let id=`accommodation:${direction}:${p.stayId}`;
  while(taken.has(id))id+=':';
  taken.add(id);hotelIds.add(id);
  return {id,index,point:p.point,title:`${direction==='start'?'Depart from':'Return to'} ${p.name}`,locked:true};
 };
 const offset=start?1:0;
 const sameOnly=activityCount===0&&start&&end&&start.point[0]===end.point[0]&&start.point[1]===end.point[1];
 return {stops:[...(start?[hotelStop(start,'start',0)]:[]),...stops.map(s=>({...s,index:s.index+offset})),...(end&&!sameOnly?[hotelStop(end,'return',activityCount+offset)]:[])],totalStops:activityCount+offset+Number(Boolean(end&&!sameOnly)),hotelIds};
}
