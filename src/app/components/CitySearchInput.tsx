import {forwardRef,lazy,Suspense,useEffect,useId,useRef,useState} from 'react';
import type {ComponentPropsWithoutRef} from 'react';
import {countryCodeForName,EVENT_CITIES,normalizeEventCity,searchEventCities} from '../../utils/eventCities.mjs';
import type {EventCity} from '../../utils/eventCities.mjs';
import './city-search-input.css';
const CitySuggestionList=lazy(()=>import('./CitySuggestionList'));

const countries=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
const normalize=(value:string)=>value.normalize('NFKD').replace(/\p{M}/gu,'').trim().toLowerCase();
const key=(city:EventCity)=>[city.country,normalize(city.name.split(',')[0]),city.lat.toFixed(2),city.lng.toFixed(2)].join(':');
const limit=6;
const MIN_QUERY_LENGTH=3;
export function citySuggestionLabel(city:EventCity){
 const country=city.country?countries.of(city.country):undefined;
 const parts=city.name.split(',').map(part=>part.trim());
 return country&&(parts.length<2||countryCodeForName(parts.at(-1))!==city.country)?city.name+', '+country:city.name;
}

type Props=Omit<ComponentPropsWithoutRef<'input'>,'value'>&{value:string;onCityPick:(city:EventCity)=>void;hideSuggestions?:boolean};
export const CitySearchInput=forwardRef<HTMLInputElement,Props>(function CitySearchInput({value,onCityPick,hideSuggestions,onFocus,onBlur,onKeyDown,onChange,...input},ref){
 const id=useId();
 const blurTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>()=>clearTimeout(blurTimer.current),[]);
 const [focused,setFocused]=useState(false);
 const [dismissed,setDismissed]=useState(false);
 const [active,setActive]=useState(-1);
 const [remote,setRemote]=useState<{query:string;cities:EventCity[]}|null>(null);
 const query=normalize(value);
 const longEnough=Array.from(query).length>=MIN_QUERY_LENGTH;
 const available=focused&&!hideSuggestions&&!input.disabled&&longEnough&&query.length<=100&&/^\p{L}/u.test(query);
 const enabled=available&&!dismissed;
 const local=available?EVENT_CITIES.filter(city=>normalize(city.name).startsWith(query)).map(normalizeEventCity).filter((city):city is EventCity=>!!city):[];
 const choices=new Map<string,EventCity>();
 for(const city of [...(remote?.query===query?remote.cities:[]),...local])if(!choices.has(key(city)))choices.set(key(city),city);
 const rows=[...choices.values()].slice(0,limit);
 const open=enabled&&rows.length>0;
 useEffect(()=>{
  if(!enabled||local.length>=limit)return;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),4500);
  const delay=setTimeout(()=>{
   void searchEventCities(value,controller.signal).then(cities=>{
    if(!controller.signal.aborted)setRemote({query,cities});
   }).catch(()=>{ /* Keep local suggestions and explicit search available. */ });
  },280);
  return()=>{clearTimeout(delay);clearTimeout(timeout);controller.abort();};
 },[enabled,query,value,local.length]);
 function pick(city:EventCity){setDismissed(true);setActive(-1);onCityPick(city);}
 return <div className="ww-city-typeahead">
  <div className="ww-city-typeahead-field">
  <input {...input} aria-describedby={[input['aria-describedby'],id+'-hint'].filter(Boolean).join(' ')} ref={ref} autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open?id:undefined}
   aria-activedescendant={open&&active>=0&&active<rows.length?id+'-'+active:undefined} value={value}
   onFocus={event=>{clearTimeout(blurTimer.current);setFocused(true);setDismissed(false);onFocus?.(event);}}
   onBlur={event=>{blurTimer.current=setTimeout(()=>{setFocused(false);setActive(-1);},300);onBlur?.(event);}}
   onChange={event=>{setDismissed(false);setActive(-1);onChange?.(event);}}
   onKeyDown={event=>{
    if(event.nativeEvent.isComposing)return;
    if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();setDismissed(true);setActive(-1);return;}
    if(available&&rows.length&&(event.key==='ArrowDown'||event.key==='ArrowUp')){
     setDismissed(false);
     event.preventDefault();setActive(index=>event.key==='ArrowDown'?(index+1)%rows.length:(index<1?rows.length-1:index-1));return;
    }
    if(event.key==='Enter'&&open&&rows[active]){event.preventDefault();pick(rows[active]);return;}
    if(event.key==='Enter')setDismissed(true);
    onKeyDown?.(event);
   }}/>
  {open&&<Suspense fallback={null}><CitySuggestionList id={id} active={active}
   options={rows.map(city=>({key:key(city),label:citySuggestionLabel(city)}))}
   onPick={index=>pick(rows[index])}/></Suspense>}
  </div>
  <small id={id+'-hint'} className="ww-city-typeahead-hint">Type at least 3 characters for city suggestions.</small>
 </div>;
});
