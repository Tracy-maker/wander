import {forwardRef,useEffect,useId,useMemo,useRef,useState} from 'react';
import type {ComponentPropsWithoutRef} from 'react';
import {countryCodeForName,EVENT_CITIES,normalizeEventCity,searchEventCities} from '../../utils/eventCities.mjs';
import type {EventCity} from '../../utils/eventCities.mjs';
import './city-search-input.css';
// This small interaction is needed as soon as the traveler types. A missing
// lazy list chunk on a flaky/offline mobile connection must not take the
// entire route down through PageServiceBoundary and discard unsaved inputs.
import CitySuggestionList from './CitySuggestionList';

const countries=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
const normalize=(value:string)=>value.normalize('NFKD').replace(/\p{M}/gu,'').trim().toLowerCase();
const key=(city:EventCity)=>[city.country,normalize(city.name.split(',')[0]),city.lat.toFixed(2),city.lng.toFixed(2)].join(':');
const limit=6;
const MIN_QUERY_LENGTH=3;
const namedCatalogue=EVENT_CITIES.map(city=>({city,query:normalize(city.name)}));
export function citySuggestionLabel(city:EventCity){
 const country=city.country?countries.of(city.country):undefined;
 const parts=city.name.split(',').map(part=>part.trim());
 return country&&(parts.length<2||countryCodeForName(parts.at(-1))!==city.country)?city.name+', '+country:city.name;
}

type Props=Omit<ComponentPropsWithoutRef<'input'>,'value'>&{value:string;onCityPick:(city:EventCity)=>void;hideSuggestions?:boolean;manualEntryHelp?:boolean};
export const CitySearchInput=forwardRef<HTMLInputElement,Props>(function CitySearchInput({value,onCityPick,hideSuggestions,manualEntryHelp,onFocus,onBlur,onKeyDown,onChange,...input},ref){
 const id=useId();
 const picked=useRef(false);
 const blurTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>()=>clearTimeout(blurTimer.current),[]);
 const [focused,setFocused]=useState(false);
 const [searchFocused,setSearchFocused]=useState(false);
 const [dismissed,setDismissed]=useState(false);
 const [composing,setComposing]=useState(false);
 const [activeKey,setActiveKey]=useState<string|null>(null);
 const [remote,setRemote]=useState<{query:string;cities:EventCity[];status:'complete'|'unavailable'}|null>(null);
 const query=normalize(value);
 const longEnough=Array.from(query).length>=MIN_QUERY_LENGTH;
 const available=focused&&!composing&&!hideSuggestions&&!input.disabled&&longEnough&&query.length<=100&&/^\p{L}/u.test(query);
 const enabled=available&&searchFocused&&!dismissed;
 const local=useMemo(()=>available?namedCatalogue.filter(row=>row.query.startsWith(query)).map(row=>normalizeEventCity(row.city)).filter((city):city is EventCity=>!!city):[],[available,query]);
 const choices=new Map<string,EventCity>();
 for(const city of [...(remote?.query===query?remote.cities:[]),...local])if(!choices.has(key(city)))choices.set(key(city),city);
 const rows=[...choices.values()].slice(0,limit);
 const active=rows.findIndex(city=>key(city)===activeKey);
 const open=available&&!dismissed&&rows.length>0;
 useEffect(()=>{
  if(!enabled||local.length>=limit)return;
  const controller=new AbortController();
  let current=true;
  const timeout=setTimeout(()=>{
   controller.abort();
   if(current)setRemote({query,cities:[],status:'unavailable'});
  },4500);
  const delay=setTimeout(()=>{
   void searchEventCities(value,controller.signal).then(cities=>{
    if(current&&!controller.signal.aborted)setRemote({query,cities,status:'complete'});
   }).catch(()=>{
    // Keep local suggestions and the manual form available on a public
    // provider timeout, malformed response, or network interruption.
    if(current&&!controller.signal.aborted)setRemote({query,cities:[],status:'unavailable'});
   }).finally(()=>clearTimeout(timeout));
  },280);
  return()=>{current=false;clearTimeout(delay);clearTimeout(timeout);controller.abort();};
 },[enabled,query,value,local.length]);
 function pick(city:EventCity|undefined){if(!city||!enabled||picked.current)return;picked.current=true;setDismissed(true);setActiveKey(null);onCityPick(city);}
 return <div className="ww-city-typeahead">
  <div className="ww-city-typeahead-field">
  <input {...input} aria-describedby={[input['aria-describedby'],id+'-hint'].filter(Boolean).join(' ')} ref={ref} autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open?id:undefined}
   aria-activedescendant={open&&active>=0&&active<rows.length?id+'-'+active:undefined} value={value}
   onFocus={event=>{clearTimeout(blurTimer.current);picked.current=false;setSearchFocused(true);setFocused(true);setDismissed(false);onFocus?.(event);}}
   onBlur={event=>{
    // Cancel async search immediately. Keep the list's layout briefly so a
    // touch on the next control isn't displaced mid-gesture as iOS blurs
    // the current input; old suggestions cannot be selected after blur.
    setSearchFocused(false);setActiveKey(null);setComposing(false);
    blurTimer.current=setTimeout(()=>setFocused(false),300);onBlur?.(event);
   }}
   onCompositionStart={event=>{setComposing(true);input.onCompositionStart?.(event);}}
   onCompositionEnd={event=>{setComposing(false);input.onCompositionEnd?.(event);}}
   onChange={event=>{picked.current=false;setDismissed(false);setActiveKey(null);onChange?.(event);}}
   onKeyDown={event=>{
    if(composing||event.nativeEvent.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();setDismissed(true);setActiveKey(null);return;}
    if(available&&rows.length&&(event.key==='ArrowDown'||event.key==='ArrowUp')){
     picked.current=false;setDismissed(false);
     event.preventDefault();setActiveKey(key(rows[event.key==='ArrowDown'?(active+1)%rows.length:(active<1?rows.length-1:active-1)]));return;
    }
    if(event.key==='Enter'&&open&&rows[active]){event.preventDefault();pick(rows[active]);return;}
    if(event.key==='Enter')setDismissed(true);
    onKeyDown?.(event);
   }}/>
  {open&&<CitySuggestionList id={id} active={active}
   options={rows.map(city=>({key:key(city),label:citySuggestionLabel(city)}))}
   onPick={choice=>pick(rows.find(city=>key(city)===choice))}/>}
  </div>
  <small id={id+'-hint'} className="ww-city-typeahead-hint" aria-live={manualEntryHelp?'polite':undefined}>{manualEntryHelp&&available&&!rows.length&&remote?.query===query?(remote.status==='unavailable'?'Suggestions unavailable. Enter city and country.':'No matches. Enter a city and country manually.'):'Type at least 3 characters for city suggestions.'}</small>
 </div>;
});
