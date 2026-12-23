const modes = { walk: 'walk', car: 'drive', transit: 'transit' };
const MAX_BYTES = 450_000;
const MAX_MULTI_ROAD_BYTES = 900_000;
const MAX_SNAP_METERS = 250;
const labels = { walk: 'WALK', car: 'CAR' };
const positive = n => Number.isFinite(n) && n > 0;
const validPoint = p => Array.isArray(p) && p.length === 2 &&
 p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

export function geoapifyCredits(hops, meters) {
 if (!Number.isSafeInteger(hops) || hops < 1 || !Number.isFinite(meters) || meters < 0) return null;
 const credits = hops + Math.floor(meters / 500_000);
 return Number.isSafeInteger(credits) ? credits : null;
}

export const sameRoutePoint=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===2&&b.length===2&&a[0]===b[0]&&a[1]===b[1];

export function geoapifyWaypoints(body) {
 if (!body || !Object.hasOwn(modes, body.mode)) return null;
 const stops = body.waypoints === undefined ? [] : body.waypoints;
 if (!Array.isArray(stops) || stops.length > 8 || (body.mode==='transit'&&stops.length)) return null;
 const points = [body.origin, ...stops, body.destination];
 return points.every(validPoint)&&!points.some((p,i)=>i>0&&sameRoutePoint(p,points[i-1])) ? points : null;
}

function haversine([a,b], [c,d]) {
 const rad = Math.PI / 180;
 const h = Math.sin((a-c)*rad/2)**2 + Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((b-d)*rad/2)**2;
 return 12_742_000 * Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}

function encodePolyline(points) {
 let result='', prevLat=0, prevLon=0;
 const add = delta => {
  let n = delta << 1;
  if (delta < 0) n = ~n;
  while (n >= 32) {result += String.fromCharCode(((n & 31) | 32) + 63); n >>>= 5;}
  result += String.fromCharCode(n+63);
 };
 for (const [lat,lon] of points) {
  const a = Math.round(lat*1e5), b = Math.round(lon*1e5);
  add(a-prevLat); add(b-prevLon); prevLat=a; prevLon=b;
 }
 return result;
}

// Destination-local plan labels, not realtime traffic or a timezone prediction.
// UTC is used only as a calendar arithmetic container; no offset is asserted.
function departureClock(body) {
 if (!/^20\d\d-\d\d-\d\d$/.test(body?.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body?.time)) return null;
 const ms = Date.parse(body.date + 'T' + body.time + ':00Z');
 return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === body.date ? ms : null;
}
const formatted = ms => new Date(ms).toISOString().slice(0,19);

function parse(value, points, body, departure, diagnostic) {
 const reject=reason=>{diagnostic.reason=reason;return null;};
 if (value?.type !== 'FeatureCollection' || !Array.isArray(value.features)) return reject('geometry_collection');
 const feature = value.features.length === 1 ? value.features[0] : null;
 const props = feature?.properties, geom = feature?.geometry;
 const hops = points.length-1;
 if (feature?.type !== 'Feature' || geom?.type !== 'MultiLineString' || !Array.isArray(geom.coordinates) ||
  geom.coordinates.length !== hops || props?.mode !== modes[body.mode] ||
  props?.distance_units !== 'meters' || !positive(props.distance) || !positive(props.time) ||
  !Array.isArray(props.legs) || props.legs.length !== hops) return reject('geometry_shape');

 // Reconcile all reported legs independent of their map geometry. An unknown
 // position in the array or inconsistent duration cannot support a partial.
 if(!props.legs.every(leg=>positive(leg?.time)&&positive(leg?.distance)))return reject('geometry_leg_time');
 const totalTime=props.legs.reduce((sum,leg)=>sum+leg.time,0);
 const totalDistance=props.legs.reduce((sum,leg)=>sum+leg.distance,0);
 if(!Number.isFinite(totalTime)||totalTime>8.64e12||!Number.isFinite(totalDistance)||
  Math.abs(totalDistance-props.distance)>Math.max(2,hops)||Math.abs(totalTime-props.time)>Math.max(2,hops))return reject('geometry_total');

 const transit=body.mode==='transit';
 let elapsed=0;
 const segments=[];
 for (const [i, line] of geom.coordinates.entries()) {
  const leg=props.legs[i],startSeconds=elapsed;
  elapsed+=leg.time;
  const hidden={index:i,status:'no_verified_route'};
  // RFC 7946 allows an optional altitude; ignore only a finite third ordinate.
  const positions=Array.isArray(line)?line.map(p=>Array.isArray(p)&&(p.length===2||p.length===3&&Number.isFinite(p[2]))?[p[1],p[0]]:null):[];
  const gap=reason=>{diagnostic.reason=diagnostic.reason==='verified'?reason:diagnostic.reason;diagnostic.failedLegs++;segments.push(hidden);};
  if(positions.length<2||!positions.every(validPoint)){gap('geometry_coordinates');continue;}
  if(haversine(positions[0],points[i])>MAX_SNAP_METERS||haversine(positions.at(-1),points[i+1])>MAX_SNAP_METERS){gap('geometry_endpoint');continue;}
  if(!positions.some(p=>p.some((n,k)=>Math.round(n*1e5)!==Math.round(positions[0][k]*1e5)))){gap('geometry_degenerate');continue;}
  const encoded=encodePolyline(positions);
  if(encoded.length>250_000){gap('geometry_encoded_cap');continue;}
  // Transit has no date/time input. Only publish an actual boarding
  // maneuver with a provider path; it is not a verified timetable.
  if(transit&&(!Array.isArray(leg.steps)||!leg.steps.some(step=>
    ['Transit','TransitTransfer','TransitRemainOn'].includes(step?.instruction?.type)&&
    Number.isInteger(step.from_index)&&Number.isInteger(step.to_index)&&
    step.from_index>=0&&step.to_index>step.from_index&&step.to_index<positions.length)))return reject('geometry_transit');
  const evidence={
   mode:transit?'TRANSIT':labels[body.mode],
   from:{name:i===0?'Start':'Stop '+i},
   to:{name:i===hops-1?'Destination':'Stop '+(i+1)},
   route:null,
   durationSeconds:leg.time,distance:leg.distance,distanceMeters:leg.distance,
   geometrySource:transit?'transit_provider':'street_network',legGeometry:{points:encoded},
   ...(transit?{transitInstructions:leg.steps.flatMap(step=>{
    const text=step?.instruction?.text;
    return typeof text==='string'&&text.length<=240&&!/[<>]|https?:|api.?key/i.test(text)?[text]:[];
   }).slice(0,30)}:{})
  };
  segments.push({index:i,status:'ok',region:'geoapify',route:{totalSeconds:leg.time,legs:[evidence]},startSeconds,endSeconds:elapsed});
 }
 if(segments.some(row=>row.status!=='ok')){
  if(transit||hops<2||!segments.some(row=>row.status==='ok'))return null;
  // Individual durations apply only to each verified segment. Do not
  // publish an arrival/departure chain across the unverified connection.
  return {segments:segments.map(({startSeconds,endSeconds,...row})=>row)};
 }
 const legs=segments.map(({route,startSeconds,endSeconds})=>({
  ...route.legs[0],
  ...(transit?{}:{start:{scheduledTime:formatted(departure+startSeconds*1000)},end:{scheduledTime:formatted(departure+endSeconds*1000)}})
 }));
 return {route:{
  totalSeconds:props.time,totalDistanceMeters:props.distance,
  ...(transit?{}:{leaveAt:formatted(departure),arriveAt:formatted(departure+props.time*1000),
  waitBeforeDepartureSeconds:0,transferCount:0}),legs
 }};
}

const fail = (upstreamStatus=null,status='unavailable',reason='invalid_request') => ({
 result:{status,routes:[]},actualCredits:null,upstreamStatus,diagnostic:{reason,failedLegs:0}
});

async function boundedJson(response,maxBytes) {
 if (Number(response.headers.get('content-length')) > maxBytes){await response.body?.cancel().catch(()=>{});return {reason:'response_too_large'};}
 if(!response.body)return {reason:'response_body'};
 const reader = response.body.getReader(), decoder = new TextDecoder();
 let bytes=0, content='';
 try {
  while (true) {
   const {done,value} = await reader.read();
   if (done) break;
   bytes += value.byteLength;
   if (bytes > maxBytes) {await reader.cancel(); return {reason:'response_too_large'};}
   content += decoder.decode(value,{stream:true});
  }
  try{return {value:JSON.parse(content + decoder.decode())};}catch{return {reason:'response_json'};}
 } finally {reader.releaseLock();}
}

// HTTP 400 alone cannot identify a bad route or a malformed request.
// Only recognize the documented Geoapify categories; never propagate the
// raw message (it may include coordinates, addresses or other private data).
// Classification is route evidence, NOT evidence of a billable charge.
function classifyRejectedRoute(value) {
 if(value?.statusCode!==400||typeof value.message!=='string')return null;
 const message=value.message;
 if(message.startsWith('No suitable edges near location'))return 'provider_no_nearby_edge';
 if(message.startsWith('No path could be found for input')||message.startsWith('Locations are in unconnected regions'))return 'provider_no_connection';
 if(message.startsWith('Too long distance between locations'))return 'provider_distance_limit';
 if(message.startsWith('"waypoints" is required')||message.startsWith('Insufficient number of locations provided')||
  message.startsWith('Failed to parse location')||/^"waypoints\[\d+\]" does not match any of the allowed types/.test(message))return 'provider_rejected_input';
 return null;
}

// No retries, redirects, raw URLs, remote errors, or raw payloads escape this adapter.
// Route geometry and metering evidence are independent. A well-formed billing
// response may contain unusable geometry; only publish independently verified legs.
export async function queryGeoapify(body,{apiKey,fetcher=fetch,timeout=5000}={}) {
 const points=geoapifyWaypoints(body), departure=departureClock(body);
 if (!points || departure === null || typeof apiKey !== 'string' || !apiKey.trim() ||
     !Number.isSafeInteger(timeout) || timeout < 1 || timeout > 60_000) return fail();
 let upstreamStatus=null;
 const signal=AbortSignal.timeout(timeout);
 try {
  const target=new URL('https://api.geoapify.com/v1/routing');
  target.search=new URLSearchParams({
   waypoints:points.map(p=>p.join(',')).join('|'),mode:modes[body.mode],units:'metric',format:'geojson',...(body.mode==='transit'?{details:'instruction_details'}:{}),apiKey
  }).toString();
  const response=await fetcher(target,{
   method:'GET',cache:'no-store',redirect:'error',signal,
   headers:{Accept:'application/geo+json'}
  });
  upstreamStatus=response.status;
  if (!response.ok){
   if(upstreamStatus===400){
    const {value}=await boundedJson(response,4096);
    const reason=classifyRejectedRoute(value);
    if(reason)return fail(upstreamStatus,reason==='provider_rejected_input'?'unavailable':'no_verified_route',reason);
   }else await response.body?.cancel().catch(()=>{});
   return fail(upstreamStatus,'unavailable','http_error');
  }
  const decoded=await boundedJson(response,points.length>2&&body.mode!=='transit'?MAX_MULTI_ROAD_BYTES:MAX_BYTES);
  if(decoded.reason)return fail(upstreamStatus,'unavailable',decoded.reason);
  const value=decoded.value;
  // Some gateways may wrap authorization/payment/config errors in a 2xx
  // transport status. Never downgrade those documented error codes to risk cooldown.
  if([401,402,403,404].includes(value?.statusCode))return fail(upstreamStatus,'unavailable','provider_auth_or_config');
  const feature=value?.type==='FeatureCollection'&&Array.isArray(value.features)&&value.features.length===1?value.features[0]:null;
  const props=feature?.properties,hops=points.length-1;
  // Metering independently precedes presentation validation. None of these
  // checks is relaxed; unknown charges still suspend the durable ledger.
  let billingReason=null;
  if(feature?.type!=='Feature')billingReason='billing_feature';
  else if(props?.mode!==modes[body.mode]||props.distance_units!=='meters')billingReason='billing_mode_units';
  else if(!positive(props.distance)||!Number.isSafeInteger(Math.floor(props.distance)))billingReason='billing_distance';
  else if(!Array.isArray(props.legs)||props.legs.length!==hops||!props.legs.every(leg=>positive(leg?.distance)))billingReason='billing_legs';
  else if(Math.abs(props.legs.reduce((sum,leg)=>sum+leg.distance,0)-props.distance)>Math.max(2,hops))billingReason='billing_total';
  if(billingReason)return fail(upstreamStatus,'no_verified_route',billingReason);
  const actualCredits=geoapifyCredits(hops,props.distance);
  if(actualCredits===null)return fail(upstreamStatus,'unavailable','billing_distance');
  const diagnostic={reason:'verified',failedLegs:0};
  let parsed;
  try{parsed=parse(value,points,body,departure,diagnostic);}catch{diagnostic.reason='geometry_exception';}
  if(!parsed)return {...fail(upstreamStatus,'no_verified_route'),actualCredits,diagnostic};
  return {
   result:parsed.route
    ?{status:'ok',coverage:'network',region:'geoapify',scheduleBased:false,realtime:false,routes:[parsed.route]}
    :{status:'partial',coverage:'partial',region:'geoapify',scheduleBased:false,realtime:false,routes:[],segments:parsed.segments},
   actualCredits,upstreamStatus,diagnostic
  };
 } catch {return fail(upstreamStatus,'unavailable',signal.aborted?'timeout':'transport');}
}
