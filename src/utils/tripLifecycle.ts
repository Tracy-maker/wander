import {workspaceLocalStorage} from './deviceWorkspaceScope.ts';
import {localDate,MAX_TRIP_DAYS,MAX_TRIP_STOPS,validDate} from './pipItinerary.mjs';

export type TripStage='planning'|'traveling'|'finished';
export type Visit={id:string;title:string;date:string;placeId?:string};
export type DayNote={date:string;text:string;title?:string};
export type TripReport={from:string;to:string;days:number;planned:number;unconfirmed:number};
export type TripLifecycle={
 stage:TripStage;
 visits:Visit[];
 notes:DayNote[];
 reviewedDates:string[];
 finishedOn:string;
 report:TripReport|null;
};
type StorageAccess=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export const lifecycleKeyPrefix='wander.trip.lifecycle.v1.';
// Date-only notes share the lifecycle storage family so backup and device clearing
// include them automatically. This reserved ID is not an itinerary.
export const unlinkedNotesId='__spending_date_notes__';
export const lifecycleEvent='wander-trip-lifecycle-changed';
export const lifecycleKey=(id:string)=>lifecycleKeyPrefix+encodeURIComponent(id);
export const tripStageName:Record<TripStage,string>={planning:'Planning',traveling:'Traveling',finished:'Finished · Archived'};
export const dailyNoteLimit=300;
export const dailyNoteTitleLimit=40;
const emptyLifecycle=():TripLifecycle=>({stage:'planning',visits:[],notes:[],reviewedDates:[],finishedOn:'',report:null});
const object=(value:unknown):Record<string,unknown>=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const text=(value:unknown,length:number)=>typeof value==='string'?value.trim().slice(0,length):'';
const date=(value:unknown)=>typeof value==='string'&&validDate(value)?value:'';
const count=(value:unknown,max:number)=>typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=max?value:null;

function normalizeReport(value:unknown):TripReport|null{
 const row=object(value),from=date(row.from),to=date(row.to),days=count(row.days,MAX_TRIP_DAYS),planned=count(row.planned,MAX_TRIP_STOPS),unconfirmed=count(row.unconfirmed,MAX_TRIP_STOPS);
 return from&&to>=from&&days&&planned!==null&&unconfirmed!==null&&unconfirmed<=planned?{from,to,days,planned,unconfirmed}:null;
}

export function normalizeTripLifecycle(value:unknown):TripLifecycle{
 const row=object(value);
 const report=normalizeReport(row.report),finishedOn=date(row.finishedOn);
 const stage=row.stage==='finished'&&report&&finishedOn?'finished':row.stage==='traveling'?'traveling':'planning';
 const visits=new Map<string,Visit>(),notes=new Map<string,DayNote>();
 if(Array.isArray(row.visits))for(const item of row.visits.slice(0,2_000)){
  const v=object(item),id=text(v.id,64),title=text(v.title,180),visitDate=date(v.date),placeId=text(v.placeId,300);
  if(id&&title&&visitDate)visits.set(id,{id,title,date:visitDate,...(placeId?{placeId}:{})});
 }
 if(Array.isArray(row.notes))for(const item of row.notes.slice(0,300)){
  const n=object(item),noteDate=date(n.date),body=text(n.text,dailyNoteLimit),title=text(n.title,dailyNoteTitleLimit);
  if(noteDate&&(body||title))notes.set(noteDate,{date:noteDate,text:body,...(title?{title}:{})});
 }
 if(stage==='planning')return {...emptyLifecycle(),notes:[...notes.values()]};
 const reviewedDates=Array.isArray(row.reviewedDates)?[...new Set(row.reviewedDates.slice(0,300).map(date).filter(Boolean))].sort():[];
 return {stage,visits:[...visits.values()],notes:[...notes.values()],reviewedDates,finishedOn:stage==='finished'?finishedOn:'',report:stage==='finished'?report:null};
}
// A tolerant display is not permission to overwrite a damaged record. All
// mutation paths (including device import) must preserve the original when
// normalization would silently discard a history row or change its status.
export function checkedTripLifecycle(value:unknown):TripLifecycle{
 if(value!==null&&(!value||typeof value!=='object'||Array.isArray(value)))throw Error('Saved trip records could not be read.');
 const row=object(value),safe=normalizeTripLifecycle(value);
 for(const field of ['visits','notes','reviewedDates'] as const){
  if(Object.hasOwn(row,field)&&!Array.isArray(row[field]))throw Error('Saved trip records could not be read.');
  if(Array.isArray(row[field])&&safe[field].length!==row[field].length)throw Error('Saved trip records could not be read without removing data.');
 }
 if(Object.hasOwn(row,'stage')&&safe.stage!==row.stage)throw Error('Saved trip records could not be read without removing data.');
 // A nonempty completion snapshot must belong to a completed trip. Older
 // planning/traveling records without these fields remain readable.
 if(row.report!=null&&safe.report===null||typeof row.finishedOn==='string'&&row.finishedOn!==''&&safe.finishedOn==='')throw Error('Saved trip records could not be read without removing data.');
 return safe;
}
export function readTripLifecycleForWrite(id:string,store?:Pick<StorageAccess,'getItem'>):TripLifecycle{
 const storage=store??workspaceLocalStorage(),value:unknown=JSON.parse(storage.getItem(lifecycleKey(id))??'null');
 return checkedTripLifecycle(value);
}
export function readTripLifecycle(id:string,store?:Pick<StorageAccess,'getItem'>):TripLifecycle{
 try{
  const storage=store??workspaceLocalStorage();
  return normalizeTripLifecycle(JSON.parse(storage.getItem(lifecycleKey(id))??'null'));
 }catch{return emptyLifecycle();}
}
export function writeTripLifecycle(id:string,next:TripLifecycle,store?:Pick<StorageAccess,'setItem'>):TripLifecycle{
 const storage=store??workspaceLocalStorage(),safe=checkedTripLifecycle(next);
 storage.setItem(lifecycleKey(id),JSON.stringify(safe));
 return safe;
}
export function removeTripLifecycle(id:string,store?:Pick<StorageAccess,'removeItem'>){
 (store??workspaceLocalStorage()).removeItem(lifecycleKey(id));
}
export function startOrReopenTrip(current:TripLifecycle):TripLifecycle{
 return {...current,stage:'traveling',finishedOn:'',report:null};
}
export function finishTrip(current:TripLifecycle,finishedOn:string,dates:string[],plannedIds:string[]):TripLifecycle{
 const visited=new Set(current.visits.map(visit=>visit.id));
 const report=normalizeReport({from:dates[0],to:dates.at(-1),days:dates.length,planned:plannedIds.length,unconfirmed:plannedIds.filter(id=>!visited.has(id)).length});
 if(current.stage!=='traveling'||!date(finishedOn)||!report)return current;
 return {...current,stage:'finished',finishedOn,report};
}
export function tripReviewClock(zone?:string,now=new Date()):{today:string;evening:boolean}{
 if(zone)try{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const part=(name:Intl.DateTimeFormatPartTypes)=>parts.find(value=>value.type===name)?.value??'';
  const today=[part('year'),part('month'),part('day')].join('-');
  if(validDate(today))return {today,evening:Number(part('hour'))>=18};
 }catch{/* Some old plans do not have a recognized destination timezone. */}
 return {today:localDate(now),evening:now.getHours()>=18};
}
export function setStopVisited(current:TripLifecycle,stop:Visit,checked:boolean):TripLifecycle{
 if(current.stage!=='traveling')return current;
 const existing=current.visits.find(visit=>visit.id===stop.id);
 if(checked&&existing)return current;
 const previous=current.visits.filter(visit=>visit.id!==stop.id);
 if(checked&&previous.length>=2000)throw Error('This trip has reached 2,000 recorded visits. Existing records were kept.');
 return checkedTripLifecycle({...current,visits:checked?[...previous,stop]:previous});
}
export function setTripDayNote(current:TripLifecycle,note:DayNote,{allowArchived=false}={}):TripLifecycle{
 if(current.stage==='finished'&&!allowArchived)return current;
 if(!validDate(note.date))throw Error('Choose a valid date for this note.');
 const other=current.notes.filter(item=>item.date!==note.date);
 const hasValue=Boolean(note.text.trim()||note.title?.trim());
 if(hasValue&&other.length>=300)throw Error('This note list has reached 300 saved days.');
 return normalizeTripLifecycle({...current,notes:hasValue?[...other,note]:other});
}
export function setTripDayReviewed(current:TripLifecycle,day:string,reviewed:boolean):TripLifecycle{
 if(current.stage!=='traveling'||!date(day))return current;
 if(reviewed&&current.reviewedDates.includes(day))return current;
 if(reviewed&&current.reviewedDates.length>=300)throw Error('This trip has reached 300 reviewed dates. Existing records were kept.');
 return checkedTripLifecycle({...current,reviewedDates:reviewed?[...current.reviewedDates,day]:current.reviewedDates.filter(value=>value!==day)});
}
export function buildTripReport(name:string,destination:string,life:TripLifecycle,{includeNotes=false}:{includeNotes?:boolean}={}):string{
 if(!life.report)return '';
 const {from,to,days,planned,unconfirmed}=life.report;
 const visits=[...life.visits].sort((a,b)=>a.date.localeCompare(b.date));
 const notes=[...life.notes].sort((a,b)=>a.date.localeCompare(b.date));
 return [
  name,'Trip summary · '+destination,from+' to '+to,'Finished on: '+life.finishedOn,'',
  'Planned days: '+days,'Dates reviewed: '+life.reviewedDates.length,'Planned stops: '+planned,'Visits recorded: '+visits.length,'Planned stops not marked visited: '+unconfirmed,'',
  'Recorded visits:',...(visits.length?visits.map(item=>item.date+' · '+item.title):['No visits recorded.']),'',
  ...(includeNotes?['Daily notes:',...(notes.length?notes.map(item=>[item.date,item.title,item.text].filter(Boolean).join(' · ')):['No notes recorded.'])]:[]),
 ].join('\n');
}
