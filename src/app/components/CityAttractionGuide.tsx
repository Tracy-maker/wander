import {useEffect,useId,useMemo,useState} from 'react';
import type {EventCity,GuidePlace} from '../../utils/eventCities.mjs';
import {fetchCityAttractions,fetchNearbyCities,mergeNearbyCities,nearbyGuideAllowed} from '../../utils/eventCities.mjs';
import {FiInfo,FiGlobe,FiMapPin} from 'react-icons/fi';
import {distanceKm} from '../../utils/discovery.mjs';
import {curatedAttractions,mergeRecommendations} from '../../utils/curatedCityGuide.mjs';
import {safeLink} from '../../utils/mapData.mjs';
import {placeItem} from '../../utils/tripPlan.mjs';
import {SavePlace} from './TripContext';
import CompactPager,{pageWindow} from './CompactPager';

const key=(c:EventCity)=>[c.country,c.name,c.lat.toFixed(4),c.lng.toFixed(4)].join(':');
const pageSize=3;

function PlaceIllustration({kind=''}: {kind?:string}){
 const water=/lake|beach|river|water|marina/i.test(kind),building=/museum|gallery|historic|landmark|temple|cathedral|art/i.test(kind);
 return <svg className="ww-nearby-picture" viewBox="0 0 200 110" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Scenic illustration, not a site photo">
  <rect width="200" height="110" fill={building?'#f1e4d3':water?'#e1eef1':'#e9efdf'}/><circle cx="152" cy="30" r="13" fill="#f5d48f"/>
  <path d="M0 75Q44 44 95 67t105-7v50H0z" fill={water?'#a8c9ce':'#b7ccae'}/><path d="M0 93q63-25 105-9t95-5v31H0z" fill={water?'#6faab9':'#e2d2a5'}/>
  {water?<><path d="M26 88h44m58 11h47m-86-17h37" fill="none" stroke="#eff8f6" strokeWidth="2" strokeLinecap="round"/><path d="M90 75h32l-6 6H95zM101 71V51l15 20z" fill="#fff6dc"/></>:building?<><path d="M65 48l29-17 29 17v39H65z" fill="#b77e5e"/><path d="M58 49l36-23 36 23z" fill="#836756"/><path d="M76 55h9v13h-9zm28 0h9v13h-9zM90 70h10v17H90z" fill="#fff3d8"/><path d="M58 88h73" stroke="#8d735c" strokeWidth="2"/></>:<><path d="M43 80V60m98 19V54" fill="none" stroke="#816b52" strokeWidth="3"/><path d="M29 61l14-27 15 27zM124 57l17-33 17 33z" fill="#68947b"/><path d="M57 106q33-27 69-26" fill="none" stroke="#fff3d2" strokeWidth="6" strokeLinecap="round"/></>}
 </svg>;
}

function NearbyPlaceCard({place,city}: {place:GuidePlace;city:EventCity}){
 const [failed,setFailed]=useState(false),[expanded,setExpanded]=useState(false),detailsId=useId(),titleId=useId();
 const photo=place.guidePhoto,url=safeLink(photo?.url),source=safeLink(photo?.source),licenseUrl=safeLink(photo?.licenseUrl);
 const author=typeof photo?.author==='string'?photo.author.trim():'';
 const license=typeof photo?.license==='string'?photo.license.trim():'';
 const showPhoto=!failed&&url?.startsWith('https://')&&source?.startsWith('https://')&&author&&license;
 const guide=safeLink(place.guideUrl),website=safeLink(place.officialWebsite||place.website)||guide;
 const map='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(place.name+' '+city.name);
 const hours=typeof place.hours==='string'?place.hours.trim():'',summary=place.summary||place.description;
 const placeType=place.kind?.replaceAll('_',' '),placeSubtitle=place.address||placeType;
 const listedHours=hours&&!/^(?:unknown|by appointment only|none|n\/a|not specified)$/i.test(hours)?(hours==='24/7'?'Open 24 hours':hours):'';
 return <article className="ww-event-card ww-agenda-card ww-nearby-place-card" aria-labelledby={titleId}>
  <div className="ww-nearby-sight-copy">
   <h4 id={titleId} title={place.name}>{place.name}</h4>
   {placeSubtitle&&<p className="ww-small" title={placeSubtitle}>{placeSubtitle}</p>}
  </div>
  <div className="ww-nearby-image">
   {showPhoto?<img className="ww-nearby-picture" src={url!} alt={place.name} width={200} height={110} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<PlaceIllustration kind={place.kind}/>}
  </div>
  <div className="ww-event-actions ww-card-action-row" role="group" aria-label="Attraction links">
   <button type="button" className="ww-nearby-details-button" aria-expanded={expanded} aria-controls={detailsId} onClick={()=>setExpanded(!expanded)}><FiInfo aria-hidden="true"/><span>Details</span></button>
   {website?<a className="ww-nearby-website" href={website} target="_blank" rel="noreferrer"><FiGlobe aria-hidden="true"/><span>{website===guide?'Guide':'Website'}</span></a>
    :<button type="button" className="ww-nearby-website" aria-label="Website unavailable" title="No website listed" disabled><FiGlobe aria-hidden="true"/><span>Website</span></button>}
   <a className="ww-nearby-directions" href={map} target="_blank" rel="noreferrer"><FiMapPin aria-hidden="true"/><span>Directions</span></a>
   <SavePlace item={placeItem({...place,website},'attraction')}/>
  </div>
  <div className="ww-agenda-details ww-nearby-details" id={detailsId} hidden={!expanded}>
   <strong className="ww-nearby-full-name">{place.name}</strong>
   {place.address&&<p className="ww-small">{place.address}</p>}
   {listedHours&&<p className="ww-small">Hours: {listedHours}</p>}
   {summary&&<p className="ww-small">{summary}</p>}
   {guide&&guide!==website&&<a className="ww-agenda-details-link" href={guide} target="_blank" rel="noreferrer">Visitor guide</a>}
   {showPhoto?<p className="ww-small"><a href={source!} target="_blank" rel="noreferrer">{author}</a> · {licenseUrl?<a href={licenseUrl} target="_blank" rel="noreferrer">{license}</a>:license}</p>:<p className="ww-small">Illustration, not a photo of this place.</p>}
  </div>
 </article>;
}

function NearbyPlaces({city}: {city:EventCity}){
 const fallback=useMemo(()=>curatedAttractions(city),[city]);
 const [state,setState]=useState<{loading:boolean;places:GuidePlace[];error:boolean}>(()=>({loading:true,places:fallback,error:false}));
 const [page,setPage]=useState(0),[attempt,retry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  let active=true;
  const timer=setTimeout(()=>controller.abort('timeout'),12000);
  fetchCityAttractions(city,controller.signal).then(data=>{
   if(active&&!controller.signal.aborted)setState({loading:false,places:mergeRecommendations(fallback,data),error:false});
  }).catch(()=>{
   if(active)setState({loading:false,places:fallback,error:!fallback.length});
  }).finally(()=>clearTimeout(timer));
  return()=>{active=false;clearTimeout(timer);controller.abort();};
 },[city,fallback,attempt]);
 const {places,loading,error}=state,{start,end}=pageWindow(page,pageSize,places.length);
 return <div className="ww-nearby-guide-places">
  {loading&&!places.length&&<p className="ww-small" role="status">Finding places to visit…</p>}
  {!loading&&!places.length&&(error?<div role="status"><p className="ww-small">Places are temporarily unavailable.</p>
   <button type="button" className="ww-secondary" onClick={()=>{setState({loading:true,places:fallback,error:false});retry(attempt+1);}}>Retry</button></div>:<p className="ww-small">No places listed for this city yet.</p>)}
  {places.length>0&&<ul aria-label="Nearby places">{places.slice(start,end).map(place=><li key={place.id}><NearbyPlaceCard key={place.guidePhoto?.url} place={place} city={city}/></li>)}</ul>}
  <CompactPager page={page} pageSize={pageSize} total={places.length} label="Nearby places pages" previousLabel="Previous nearby places" nextLabel="Next nearby places" onPageChange={setPage}/>
 </div>;
}

export function NearbyCityGuide({primary}: {primary:EventCity}){
 const [remote,setRemote]=useState<unknown[]>([]),[selected,setSelected]=useState('');
 useEffect(()=>{
  if(!nearbyGuideAllowed(primary))return;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort('timeout'),8500);
  fetchNearbyCities(primary,controller.signal).then(rows=>{if(!controller.signal.aborted)setRemote(rows);}).catch(()=>{}).finally(()=>clearTimeout(timer));
  return()=>{clearTimeout(timer);controller.abort();};
 },[primary]);
 const choices=useMemo(()=>{
  const rows=mergeNearbyCities(primary,remote);
  if(primary.name.split(',')[0]!=='Melbourne')return rows;
  const priority=['Geelong','Ballarat','Bendigo','Torquay'];
  const rank=(name:string)=>priority.includes(name)?priority.indexOf(name):99;
  return [...rows].sort((a,b)=>rank(a.name)-rank(b.name));
 },[primary,remote]);
 const city=choices.find(c=>key(c)===selected)||choices[0];
 if(!city)return null;
 return <aside className="ww-calendar-nearby" aria-label="NEARBY CITY attractions">
  <header className="ww-month-heading"><h2>Nearby City</h2></header>
  <div className="ww-calendar-nearby-panel">
  {choices.length>1&&<label className="ww-event-filter"><span className="sr-only">Nearby city</span><select aria-label="Nearby city" value={key(city)} onChange={e=>setSelected(e.target.value)}>
   {choices.map(c=><option key={key(c)} value={key(c)}>{c.name} · {Math.round(distanceKm(primary,c))} km</option>)}
  </select></label>}
  {choices.length===1&&<h3 className="ww-nearby-town">{city.name}</h3>}
  <NearbyPlaces city={city} key={key(city)}/>
  </div>
 </aside>;
}
