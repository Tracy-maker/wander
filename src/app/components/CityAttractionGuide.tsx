import {useEffect,useId,useMemo,useState} from 'react';
import type {EventCity,GuidePlace} from '../../utils/eventCities.mjs';
import {fetchCityAttractions,fetchNearbyCities,mergeNearbyCities,nearbyGuideAllowed} from '../../utils/eventCities.mjs';
import {FiInfo,FiGlobe,FiMapPin} from 'react-icons/fi';
import {distanceKm,reusableGuidePhoto} from '../../utils/discovery.mjs';
import {curatedAttractions,mergeRecommendations} from '../../utils/curatedCityGuide.mjs';
import {safeLink} from '../../utils/mapData.mjs';
import {placeItem} from '../../utils/tripPlan.mjs';
import {SavePlace} from './TripContext';
import ScrollablePanel from './ScrollablePanel';
import {Link} from 'react-router-dom';
import {publicAccommodationLink} from '../../utils/pipDestination';
import {FiChevronDown} from 'react-icons/fi';

const key=(c:EventCity)=>[c.country,c.name,c.lat.toFixed(4),c.lng.toFixed(4)].join(':');

function NearbyPlaceCard({place,city}: {place:GuidePlace;city:EventCity}){
 const [failed,setFailed]=useState(false),[expanded,setExpanded]=useState(false),detailsId=useId(),titleId=useId();
 const photo=place.guidePhoto,url=safeLink(photo?.url),source=safeLink(photo?.source),licenseUrl=safeLink(photo?.licenseUrl);
 const author=typeof photo?.author==='string'?photo.author.trim():'';
 const license=typeof photo?.license==='string'?photo.license.trim():'';
 const showPhoto=!failed&&reusableGuidePhoto(photo);
 const guide=safeLink(place.guideUrl),website=safeLink(place.officialWebsite||place.website)||guide;
 const map='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(place.name+' '+city.name);
 const hours=typeof place.hours==='string'?place.hours.trim():'',summary=place.summary||place.description;
 const placeType=place.kind?.replaceAll('_',' '),placeSubtitle=place.address||placeType;
 const listedHours=hours&&!/^(?:unknown|by appointment only|none|n\/a|not specified)$/i.test(hours)?(hours==='24/7'?'Open 24 hours':hours):'';
 return <article className="ww-event-card ww-agenda-card ww-nearby-place-card" data-card-photo={showPhoto||undefined} aria-labelledby={titleId}>
  <div className="ww-nearby-sight-copy">
   <h4 id={titleId} title={place.name}>{place.name}</h4>
   {placeSubtitle&&<p className="ww-small" title={placeSubtitle}>{placeSubtitle}</p>}
  </div>
  {showPhoto&&<div className="ww-nearby-image">
   <img className="ww-nearby-picture" src={url!} alt={place.name} width={320} height={180} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>
  </div>}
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
   {showPhoto?<p className="ww-small"><a href={source!} target="_blank" rel="noreferrer">{author}</a> · {licenseUrl?<a href={licenseUrl} target="_blank" rel="noreferrer">{license}</a>:license}</p>:null}
  </div>
 </article>;
}

function NearbyPlaces({city}: {city:EventCity}){
 const fallback=useMemo(()=>curatedAttractions(city),[city]);
 const [state,setState]=useState<{loading:boolean;places:GuidePlace[];error:boolean}>(()=>({loading:true,places:fallback,error:false}));
 const [attempt,retry]=useState(0);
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
 const {places,loading,error}=state;
 return <div className="ww-nearby-guide-places">
  {loading&&!places.length&&<p className="ww-small" role="status">Finding places to visit…</p>}
  {!loading&&!places.length&&(error?<div role="status"><p className="ww-small">Places are temporarily unavailable.</p>
   <button type="button" className="ww-secondary" onClick={()=>{setState({loading:true,places:fallback,error:false});retry(attempt+1);}}>Retry</button></div>:<p className="ww-small">No places listed for this city yet.</p>)}
  {places.length>0&&<ScrollablePanel label={'Sightseeing in '+city.name} initialItems={2}>
   <ul aria-label="Nearby places">{places.map(place=><li data-scroll-item key={place.id}><NearbyPlaceCard key={place.guidePhoto?.url} place={place} city={city}/></li>)}</ul>
  </ScrollablePanel>}
 </div>;
}

export function NearbyCityGuide({primary,day}: {primary:EventCity;day:string}){
 const [remote,setRemote]=useState<unknown[]>([]),[selected,setSelected]=useState<string|null>('');
 const groupId=useId();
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
 if(!choices.length)return null;
 const active=selected===''?key(choices[0]):selected;
 return <aside className="ww-calendar-nearby" aria-label="NEARBY CITY attractions">
  <header className="ww-month-heading"><h2>Nearby City</h2></header>
  <div className="ww-calendar-nearby-panel">
   {choices.map((city,index)=>{
    const cityId=key(city),open=active===cityId,trigger=groupId+'-city-'+index,panel=trigger+'-panel';
    const selectedCity={label:city.name,lat:city.lat,lng:city.lng},stay=publicAccommodationLink(selectedCity);
    const context=new URLSearchParams({destination:city.name,lat:String(city.lat),lng:String(city.lng)});
    const food=new URLSearchParams(context);food.set('view','food');
    const agenda=new URLSearchParams(context);agenda.set('date',day);
    return <section key={cityId} className="ww-nearby-city-group">
     <h3 className="ww-nearby-town"><button type="button" id={trigger} aria-expanded={open} aria-controls={panel}
      onClick={()=>setSelected(open?null:cityId)}>
      <span>{city.name}</span><span className="ww-small">{Math.round(distanceKm(primary,city))} km</span><FiChevronDown aria-hidden="true"/>
     </button></h3>
     <div id={panel} className="ww-nearby-city-body" role="region" aria-labelledby={trigger} hidden={!open}>
      {open&&<>
       <NearbyPlaces city={city}/>
       <nav className="ww-nearby-city-links" aria-label={'More in '+city.name}>
        <Link to={'/attractions?'+food}>Food &amp; Drink</Link>
        <Link to={'/events?'+agenda}>Agenda</Link>
        {stay&&<Link to={stay}>Stays</Link>}
       </nav>
      </>}
     </div>
    </section>;
   })}
  </div>
 </aside>;
}
