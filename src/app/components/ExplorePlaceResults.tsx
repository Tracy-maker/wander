import {useEffect,useState} from 'react';
import type {ReactNode,RefObject} from 'react';
import {FiInfo,FiMapPin} from 'react-icons/fi';
import {accommodationTypeLabel} from '../../utils/accommodationTypes';
import {accommodationFacilityOptions,accommodationFacilityStatus} from '../../utils/accommodationFacilities';
import {coordinate,safeLink} from '../../utils/mapData.mjs';
import {FOOD_DIETS,listedDiet,placePhotoCandidates} from '../../utils/discovery.mjs';
import type {FailedPhotos,MappedPlace,MapPoint,RankedPlace} from '../../utils/discovery.mjs';
import {EXPLORE_LABELS} from '../../utils/exploreCategories.mjs';
import type {ExploreGroup} from '../../utils/exploreCategories.mjs';
import type {DiscoveryTripLocation} from '../../utils/discoveryTrip';
import {favoriteCityFromSearch} from '../../utils/favoriteCities.mjs';
import {accommodationFavorite,placeItem} from '../../utils/tripPlan.mjs';
import ServiceNotice from './ServiceNotice';
import ScrollablePanel from './ScrollablePanel';
import {SavePlace} from './TripContext';
import SaveAccommodationFavorite from './SaveAccommodationFavorite';
import AddStayToTrip from './AddStayToTrip';
import AddDiscoveryTripStop from './AddDiscoveryTripStop';

function ExploreResultCards({enabled,revision,children}: {enabled:boolean;revision:number;children:ReactNode}){
 return <ScrollablePanel label="Place result cards" className={enabled?"ww-explore-results-panel":undefined} resetKey={revision} initialItems={enabled?6:undefined} mobileItems={3} compactOnMobile={enabled} mobileOnly={!enabled} reserveHint={enabled}>{children}</ScrollablePanel>;
}
function directionsUrl(p: MappedPlace){const point=coordinate(p.latitude,p.longitude);return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(point?point.lat+','+point.lng:[p.name,p.address].filter(Boolean).join(' '));}
function FoodDirections({place,labelSuffix=""}: {place: MappedPlace;labelSuffix?:string}){return <a className="ww-food-directions" href={directionsUrl(place)} target="_blank" rel="noreferrer" aria-label={'Get directions to '+place.name+labelSuffix}><FiMapPin aria-hidden="true"/><span>Directions</span></a>;}

function FoodDietFacts({place}: {place:MappedPlace}){
 const listed=FOOD_DIETS.filter(diet=>listedDiet(place,diet));
 return listed.length?<p className="ww-small">Listed dietary options: {listed.map(diet=>diet[0].toUpperCase()+diet.slice(1)).join(', ')}. Confirm with the venue.</p>:null;
}
function StayFacts({place,stale}:{place:MappedPlace;stale:boolean}){
 const facilities=accommodationFacilityOptions.filter(([id])=>accommodationFacilityStatus(place.accommodationFacilities,id,stale)==='yes').map(([,label])=>label);
 const official=safeLink(place.officialWebsite),listed=!place.source?.includes('Photon')?safeLink(place.website):null;
 return <>{facilities.length>0&&<p className="ww-small">Listed facilities: {facilities.join(', ')}</p>}
 {(official||listed)&&<a className="ww-small" href={official||listed||undefined} target="_blank" rel="noreferrer">{official?'Official website':'Listed website'}</a>}</>;
}
function PlacePhoto({place,failedUrls=[],onPhotoError,reusableOnly=false}: {reusableOnly?:boolean;place: MappedPlace; failedUrls?: string[]; onPhotoError?: (id: string, url: string) => void}){
 const [localFailed,setLocalFailed]=useState<string[]>([]);
 const candidates=placePhotoCandidates(place);
 const candidate=candidates.find(c=>(!reusableOnly||!!c.credit)&&!localFailed.includes(c.url)&&!failedUrls.includes(c.url));
 const photo=candidate?.credit,url=candidate?.url;
 useEffect(()=>setLocalFailed([]),[place.id]);
 function failed(){if(!url)return;setLocalFailed(previous=>previous.includes(url)?previous:[...previous,url]);onPhotoError?.(place.id,url);}
 return url?<figure className="ww-guide-photo"><img key={url} src={url} alt={place.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={failed}/>{photo?<figcaption>Photo: <a href={photo.source} target="_blank" rel="noreferrer">{photo.author}</a> · {photo.licenseUrl?<a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>:photo.license}</figcaption>:null}</figure>:null;
}
type PlacePresentation={
 explore:boolean;category:string;essentials:boolean;staleResults:boolean;
 activeLocationLabel:string;cityAnchor:MapPoint|null;
 failedPhotos:FailedPhotos;reportPhotoError:(id:string,url:string)=>void;
};
type ResultsProps=PlacePresentation&{
 tripLocation:DiscoveryTripLocation|null;visible:RankedPlace[];type:'attractions'|'restaurants';busy:boolean;error:string;hasSearched:boolean;limitedResults:boolean;
 accommodationFiltered:boolean;externalFood?:{label:string;href:string};onRetry:()=>void;listRevision:number;
 selected:string|null;onSelect:(place:RankedPlace)=>void;registerCard:(id:string,element:HTMLElement|null)=>void;onOpen:(place:RankedPlace)=>void;
};

export function ExplorePlaceResults({
 explore,category,essentials,staleResults,activeLocationLabel,cityAnchor,failedPhotos,reportPhotoError,
 tripLocation,visible,type,busy,error,hasSearched,limitedResults,accommodationFiltered,externalFood,onRetry,listRevision,selected,onSelect,registerCard,onOpen,
}:ResultsProps){
 const attractions=type==='attractions',historical=visible.some(place=>place.historical);
 return <section id="explore-results" tabIndex={-1} aria-label="Nearby places" className={(explore?"":"bg-white ")+"ww-place-list p-4"}><div className="ww-nearby-heading">{explore&&<span className="ww-kicker">Discover nearby</span>}
      <h2 className="ww-section-title">{category?EXPLORE_LABELS[category]:attractions?'Things to do nearby':'Nearby places'}</h2>
      {!busy&&!error&&visible.length>0&&<p className="ww-nearby-count">{visible.length} {visible.length===1?'matching place':'matching places'}</p>}
    </div>
    <ExploreResultCards enabled={explore} revision={listRevision}>
    {limitedResults&&!busy&&!error&&<ServiceNotice kind="partial" title="Limited map results." message="The main discovery service did not return a usable list. This smaller map search may miss places within the chosen area." retryLabel="Retry search" onRetry={onRetry} externalLink={externalFood}/> }
    {staleResults&&!busy&&!error&&<ServiceNotice kind="partial" title="Live listings are unavailable." message="Showing previously checked places; confirm details before you go."/>}
 {!busy&&!error&&visible.length>0&&<p className="ww-small">Distances are straight-line. Use Directions for travel routes.</p>}
 {busy&&<ServiceNotice kind="loading" title="Loading places…"/>}
 {error&&<ServiceNotice kind="unavailable" title="Nearby places are temporarily unavailable." message="Your search area and filters are still selected. Try again or check another map." externalLink={externalFood} retryLabel="Retry search" onRetry={onRetry}/>}
 {!busy&&!error&&hasSearched&&!visible.length&&<ServiceNotice kind="empty" compact title={limitedResults?'No matching places in the limited map search.':type==='restaurants'?'No matching food listings found nearby.':category==='lodging'&&accommodationFiltered?'No matching accommodation in these results.':category?'None found in this area.':'No places found.'} message={type==='restaurants'?'Try a different cuisine or search another area on the map.':category==='lodging'&&accommodationFiltered?'Clear a filter or widen the distance. Unmapped or unverified facilities do not count as matches.':'Try a wider distance or choose another location.'} externalLink={externalFood}/>}
 {historical&&<p className="text-sm bg-amber-50 rounded-lg p-3 mb-3">2024 listings · Check opening status. <a className="underline" href="https://data.melbourne.vic.gov.au/explore/dataset/cafes-and-restaurants-with-seating-capacity/" target="_blank" rel="noreferrer">Details</a></p>}
 {visible.map((p,index)=><article key={p.id} data-scroll-item ref={el=>registerCard(p.id,el)} className={'ww-discovery-card border mb-3 '+(p.id===selected?'border-blue-600 bg-blue-50':'border-gray-200')}><div className="ww-nearby-summary"><div className="ww-nearby-text"><h3 aria-label={p.name} className="text-left font-bold text-lg text-black"><span className="ww-rank" aria-hidden="true">{index+1}</span><span className="sr-only"> </span>{explore?<button type="button" aria-label={'Show '+p.name+' on map'} onClick={()=>onSelect(p)} aria-pressed={p.id===selected}>{p.name}</button>:p.name}</h3>{<p className="ww-food-address"><FiMapPin aria-hidden="true"/><span>{p.address||"Street address unavailable · use directions"}</span></p>}
 {explore?<p className="ww-nearby-meta">
      {category==='lodging'?<span className="ww-nearby-kind">{accommodationTypeLabel(p.kind)}</span>:p.kind&&<span className="ww-nearby-kind">{p.kind.replaceAll('_',' ')}</span>}
      {Number.isFinite(p.distance)&&<span className="ww-nearby-distance">{p.distance.toFixed(1)} km</span>}
      {p.rating!==null&&<span>★ {p.rating} / 5{p.num_reviews?` · ${p.num_reviews} reviews`:''}</span>}
    </p>:<p className="text-sm">{p.rating!==null?`★ ${p.rating} / 5 · `:''}{p.rating!==null&&p.num_reviews?`${p.num_reviews} reviews · `:''}{Number.isFinite(p.distance)?p.distance.toFixed(1)+' km':''}</p>}
    {essentials&&!p.hours&&<span className="ww-nearby-kind ww-nearby-hours">Opening hours not confirmed.</span>}</div>
 {(!explore||category==='lodging')&&<PlacePhoto reusableOnly={category==='lodging'} place={p} failedUrls={failedPhotos[p.id]} onPhotoError={reportPhotoError}/>}</div>
 {!attractions&&<FoodDietFacts place={p}/>}
 {Array.isArray(p.cuisine)&&p.cuisine.length>0&&<p className="text-sm">{p.cuisine.map(c=>typeof c==='string'?c:c.name).filter(Boolean).join(', ')}</p>}
 {!explore&&!attractions&&typeof p.description==='string'&&p.description.trim()&&<p className="ww-food-description">{p.description.slice(0,240)}{p.description.length>240?'…':''}</p>}
 {!explore&&attractions&&(safeLink(p.web_url)!||(safeLink(p.officialWebsite||p.website)!&&!p.source?.includes('Photon'))||safeLink(p.guideUrl)!)&&<div className="ww-place-route-links">{safeLink(p.web_url)!&&<a href={safeLink(p.web_url)!} target="_blank" rel="noreferrer">Tripadvisor</a>}{safeLink(p.officialWebsite||p.website)!&&!p.source?.includes('Photon')&&<a href={safeLink(p.officialWebsite||p.website)!} target="_blank" rel="noreferrer">Website</a>}{attractions&&safeLink(p.guideUrl)!&&<a href={safeLink(p.guideUrl)!} target="_blank" rel="noreferrer">Visitor guide</a>}</div>}{category==='lodging'&&<StayFacts place={p} stale={staleResults}/>}<div className="ww-food-actions ww-card-action-row">{explore&&tripLocation&&category!=='lodging'&&<AddDiscoveryTripStop item={placeItem(p,attractions?'attraction':'food',favoriteCityFromSearch(activeLocationLabel,cityAnchor,p))} location={tripLocation}/>}<button type="button" className="ww-place-details-link" aria-label={"Explore "+p.name} onClick={()=>onOpen(p)}><FiInfo aria-hidden="true"/><span>Details</span></button>
 <FoodDirections place={p}/>{category==='lodging'?<SaveAccommodationFavorite item={accommodationFavorite(p,favoriteCityFromSearch(activeLocationLabel,cityAnchor,p))}/>:<SavePlace item={placeItem(p,attractions?'attraction':'food',favoriteCityFromSearch(activeLocationLabel,cityAnchor,p))}/>}</div></article>)}
    </ExploreResultCards>
    </section>;
}

type FocusProps=Pick<PlacePresentation,'category'|'activeLocationLabel'|'cityAnchor'>&{
 tripLocation:DiscoveryTripLocation|null;place:RankedPlace;position:number;total:number;attractions:boolean;onOpen:(place:RankedPlace)=>void;
};
export function ExploreFocus({place,position,total,category,attractions,activeLocationLabel,cityAnchor,onOpen,tripLocation}:FocusProps){
 const city=favoriteCityFromSearch(activeLocationLabel,cityAnchor,place);
 return <section aria-label="Place in focus" tabIndex={-1} className="ww-atlas-focus">
  <span className="ww-kicker">{String(position).padStart(2,'0')} / {String(total).padStart(2,'0')}{place.kind?' · '+(category==='lodging'?accommodationTypeLabel(place.kind):place.kind.replaceAll('_',' ')):''}</span>
  <p className="ww-atlas-focus-name" aria-live="polite">{place.name}</p>
  <p className="ww-small">{Number.isFinite(place.distance)?place.distance.toFixed(1)+' km away · straight-line distance':place.address||'Use directions to check the location'}</p>
  <div className="ww-detail-actions">{tripLocation&&category!=='lodging'&&<AddDiscoveryTripStop item={placeItem(place,attractions?'attraction':'food',city)} location={tripLocation} labelSuffix=" in focus"/>}<button className="ww-map-btn" type="button" aria-label={'Details for '+place.name+' in focus'} onClick={()=>onOpen(place)}><FiInfo aria-hidden="true"/> Details</button><FoodDirections place={place} labelSuffix=" in focus"/>
   {category==='lodging'?<SaveAccommodationFavorite item={accommodationFavorite(place,city)} labelSuffix=" in focus"/>:<SavePlace item={placeItem(place,attractions?'attraction':'food',city)} labelSuffix=" in focus"/>}
  </div>
 </section>;
}

type DetailProps=PlacePresentation&{
 detailDialog:RefObject<HTMLDialogElement>;detailPlace:RankedPlace|null;onClose:()=>void;
 attractions:boolean;group:ExploreGroup;tripLocation:DiscoveryTripLocation|null;
};

export function ExplorePlaceDetails({
 explore,category,essentials,staleResults,activeLocationLabel,cityAnchor,failedPhotos,reportPhotoError,
 detailDialog,detailPlace,onClose,attractions,group,tripLocation,
}:DetailProps){
 return <dialog ref={detailDialog} className="ww-place-detail" aria-labelledby="ww-place-title" onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
      {detailPlace&&<div className="ww-place-detail-inner"><div className="ww-detail-heading"><div><span className="ww-kicker">{group==='transport'&&attractions?'TRANSPORT':group==='stays'?'STAYS':essentials?'TRAVEL ESSENTIALS':attractions?'A LITTLE ADVENTURE':'YOUR NEXT BITE'}</span><h2 id="ww-place-title">{detailPlace.name}</h2></div><button type="button" className="ww-detail-close" aria-label="Close place details" autoFocus onClick={()=>detailDialog.current!.close()}>×</button></div>
      {(!explore||category==='lodging')&&<PlacePhoto reusableOnly={category==='lodging'} place={detailPlace} failedUrls={failedPhotos[detailPlace.id]} onPhotoError={reportPhotoError}/>}
      <p>{detailPlace.rating!==null?'★ '+detailPlace.rating+' / 5 · ':''}{Number.isFinite(detailPlace.distance)?detailPlace.distance.toFixed(1)+' km straight-line distance':''}</p>
      <p>{detailPlace.address||'See map for address'}</p>
      {Array.isArray(detailPlace.cuisine)&&detailPlace.cuisine.length>0&&<p>{detailPlace.cuisine.map(c=>typeof c==='string'?c:c.name).join(', ')}</p>}
      {!attractions&&<FoodDietFacts place={detailPlace}/>}
      {detailPlace.summary&&<p>{detailPlace.summary}</p>}
 {!attractions&&typeof detailPlace.description==='string'&&<p>{detailPlace.description.slice(0,500)}</p>}
 {detailPlace.hours&&<p>Listed hours: {detailPlace.hours}</p>}
 {detailPlace.source&&<p className="ww-small">Listing source: {detailPlace.source}</p>}
 {detailPlace.feeChecked&&<p className="ww-small">Listed admission last checked: {detailPlace.feeChecked}</p>}
      {category==='lodging'&&<StayFacts place={detailPlace} stale={staleResults}/>} {explore&&category!=='lodging'&&<div className="ww-place-route-links">
        {safeLink(detailPlace.web_url)&&<a href={safeLink(detailPlace.web_url)??undefined} target="_blank" rel="noreferrer">Tripadvisor</a>}
        {safeLink(detailPlace.officialWebsite||detailPlace.website)&&!detailPlace.source?.includes('Photon')&&<a href={safeLink(detailPlace.officialWebsite||detailPlace.website)??undefined} target="_blank" rel="noreferrer">Website</a>}
        {safeLink(detailPlace.guideUrl)&&<a href={safeLink(detailPlace.guideUrl)??undefined} target="_blank" rel="noreferrer">Visitor guide</a>}
      </div>}
      {explore&&tripLocation&&category!=='lodging'&&<p className="ww-small"><strong>Add to trip</strong> lets you choose a day. <strong>Save</strong> keeps the place in Favorites without adding it to your plan.</p>}
      <div className="ww-detail-actions">{explore&&tripLocation&&category==='lodging'&&<AddStayToTrip place={detailPlace} location={tripLocation}/>} {explore&&tripLocation&&category!=='lodging'&&<AddDiscoveryTripStop item={placeItem(detailPlace,attractions?'attraction':'food',favoriteCityFromSearch(activeLocationLabel,cityAnchor,detailPlace))} location={tripLocation}/>}
 {category==='lodging'?<SaveAccommodationFavorite item={accommodationFavorite(detailPlace,favoriteCityFromSearch(activeLocationLabel,cityAnchor,detailPlace))}/>:<SavePlace item={placeItem(detailPlace,attractions?'attraction':'food',favoriteCityFromSearch(activeLocationLabel,cityAnchor,detailPlace))}/>}<FoodDirections place={detailPlace}/></div><p className="ww-small">{essentials?'Check access and opening hours before visiting.':'Check opening hours and prices before visiting.'}</p></div>}
    </dialog>;
}
