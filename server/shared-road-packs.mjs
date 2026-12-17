import catalog from '../lab/route-engine/shared-roads/pack-catalog.json' with {type:'json'};
import lock from '../lab/route-engine/shared-roads/pilot-sources.json' with {type:'json'};

const CELL=5;
const lookup=new Map(lock.sources.map(row=>[row.id,row]));
const grid=new Map();
const footprints=[];
const key=(lat,lon)=>Math.floor((lat+90)/CELL)*100+Math.floor((lon+180)/CELL);
const contains=([lat,lon],[s,n,w,e])=>lat>=s&&lat<=n&&lon>=w&&lon<=e;
const seen=new Set();
for(const pack of catalog.packs){
 if(!/^[a-z][a-z0-9-]{0,31}$/.test(pack.id)||seen.has(pack.id))throw Error('Invalid road pack id');
 seen.add(pack.id);
 for(const id of pack.footprints){
  const source=lookup.get(id);
  if(!source||source.id.length>25)throw Error('Unknown road footprint');
  const [s,n,w,e]=source.bounds;
  if(!source.bounds.every(Number.isFinite)||s< -90||n>90||w< -180||e>180||s>=n||w>=e)throw Error('Invalid road footprint bounds');
  const row={id:'shared-'+id,bounds:source.bounds,packId:pack.id,compatibility:pack.compatibility===true};
  footprints.push(row);
  // Coarse grid only prunes candidates. Exact checks are always required for both stops.
  for(let y=Math.floor((s+90)/CELL);y<=Math.floor((n+90)/CELL);y++)
   for(let x=Math.floor((w+180)/CELL);x<=Math.floor((e+180)/CELL);x++){
    const cell=y*100+x;
    if(!grid.has(cell))grid.set(cell,[]);
    grid.get(cell).push(row);
   }
 }
}
export function sharedFootprints(ends){
 if(!ends)return footprints;
 const [a,b]=ends;
 const candidates=grid.get(key(...a))??[];
 return candidates.filter(row=>contains(a,row.bounds)&&contains(b,row.bounds));
}

export function packTargets(raw){
 const targets=new Map();
 if(typeof raw!=='string'||raw.length>24000)return targets;
 try{
  const cfg=JSON.parse(raw);
  if(!cfg||cfg.schema!==1||!Array.isArray(cfg.targets)||cfg.targets.length>128)return targets;
  for(const row of cfg.targets){
   if(!row||!seen.has(row.pack)||targets.has(row.pack)||row.zeroOverage!==true)throw Error('Invalid pack target');
   const actual=new URL(row.url),approved=new URL(row.trustedUrl);
   if([actual,approved].some(u=>u.protocol!=='https:'||!u.hostname.endsWith('.vercel.app')||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)||actual.origin!==approved.origin)
    throw Error('Invalid pack origin');
   targets.set(row.pack,actual.origin);
  }
 }catch{return new Map();}
 return targets;
}
