export type OpeningHours={opens:string;closes:string};
export type VerifiedSchedule={
 kind:'exhibition'|'market'|'festival'|'recurring';from:string;to:string;zone:string;
 hours:(OpeningHours&{days:number[]})[];exceptions:Record<string,OpeningHours|null>;sourceUrl:string;checkedOn:string;
};
const day=(x:unknown): x is string=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const civil=(x:unknown):x is string=>typeof x==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x);
function interval(value:unknown): value is OpeningHours{
 const o=value as OpeningHours|undefined;
 return !!o&&civil(o.opens)&&civil(o.closes)&&o.opens<o.closes;
}
export function verifiedSchedule(value:unknown):VerifiedSchedule|undefined{
 const s=value as VerifiedSchedule|undefined;
 if(!s||!['exhibition','market','festival','recurring'].includes(s.kind)||
    !day(s.from)||!day(s.to)||!day(s.checkedOn)||s.checkedOn>s.to||s.to<s.from||
    Date.parse(s.to)-Date.parse(s.from)>365*86400000||typeof s.zone!=='string'||
    typeof s.sourceUrl!=='string'||!Array.isArray(s.hours)||s.hours.length===0||s.hours.length>7||
    !s.exceptions||typeof s.exceptions!=='object'||Array.isArray(s.exceptions))return;
 try{const url=new URL(s.sourceUrl);if(url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.'))return;
  new Intl.DateTimeFormat('en',{timeZone:s.zone});
 }catch{return;}
 const used=new Set<number>();
 for(const row of s.hours){
  if(!interval(row)||!Array.isArray(row.days)||!row.days.length||row.days.length>7)return;
  for(const wd of row.days){if(!Number.isInteger(wd)||wd<0||wd>6||used.has(wd))return;used.add(wd);}
 }
 const exceptions=Object.entries(s.exceptions);
 if(exceptions.length>366||exceptions.some(([d,h])=>!day(d)||d<s.from||d>s.to||h!==null&&!interval(h)))return;
 return {kind:s.kind,from:s.from,to:s.to,zone:s.zone,hours:s.hours.map(({opens,closes,days})=>({opens,closes,days:[...days]})),
  exceptions:Object.fromEntries(exceptions.map(([d,h])=>[d,h&&{opens:h.opens,closes:h.closes}])),sourceUrl:s.sourceUrl,checkedOn:s.checkedOn};
}
export function localEventHours(s:VerifiedSchedule,d:string):OpeningHours|undefined{
 if(!day(d)||d<s.from||d>s.to)return;
 return Object.hasOwn(s.exceptions,d)?s.exceptions[d]??undefined:s.hours.find(h=>h.days.includes(new Date(d).getUTCDay()));
}
export function verifiedScheduleDates(s:VerifiedSchedule,from=s.from,to=s.to):string[]{
 const first=from<s.from?s.from:from,last=to>s.to?s.to:to, result:string[]=[];
 for(let t=Date.parse(first),end=Date.parse(last);t<=end;t+=86400000){
  const d=new Date(t).toISOString().slice(0,10);if(localEventHours(s,d))result.push(d);
 }
 return result;
}
