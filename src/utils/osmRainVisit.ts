// Map fields alone are not proof. Keep the original evidence together, so
// merging a name/photo/fee from a separate listing cannot certify a visit.
export type MappedRainVisit={entity:string;hours:string;hoursChecked:string;feeChecked:string;latitude:number;longitude:number};
const entityPattern=/^(?:node|way|relation)\/[1-9]\d{0,14}$/;
const day=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
export function osmDeferredVisit(entity:string,tags:Readonly<Partial<Record<string,string>>>|undefined,latitude:number|undefined,longitude:number|undefined):MappedRainVisit|undefined{
 if(!entityPattern.test(entity)||latitude===undefined||longitude===undefined||
  !Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180||!tags||tags.fee!=='no'||
  !(/^(?:museum|gallery|aquarium|attraction|viewpoint|zoo|theme_park)$/.test(tags.tourism??'')||
    /^(?:park|garden|nature_reserve)$/.test(tags.leisure??'')||
    /^(?:castle|fort|palace|monument|memorial|archaeological_site)$/.test(tags.historic??'')||
    tags.natural==='beach'||tags.boundary==='national_park'||tags.man_made==='lighthouse')||
  !['','yes','public'].includes(tags.access??'')||tags['access:conditional']||tags['fee:conditional']||tags['reservation:conditional']||
  !['','no'].includes(tags.reservation??'')||tags.disused==='yes'||tags.abandoned==='yes'||tags.construction||
  tags['opening_hours:signed']==='no'||!tags.opening_hours||tags.opening_hours.length>120||
  !day(tags['check_date:opening_hours'])||!day(tags['check_date:fee']))return;
 // Do not turn an undated listing or an unspecified "last checked" field into
 // proof of either opening hours or general admission.
 return {entity,hours:tags.opening_hours,hoursChecked:tags['check_date:opening_hours'],feeChecked:tags['check_date:fee'],latitude,longitude};
}

/** Indoor use retains the original, narrower evidence gate. General deferred
 * visits may include checked public outdoor sights, never rain replacements. */
export function osmRainVisit(entity:string,tags:Readonly<Partial<Record<string,string>>>|undefined,latitude:number|undefined,longitude:number|undefined):MappedRainVisit|undefined{
 if(tags?.indoor!=='yes'||!/^(?:museum|gallery|aquarium|attraction)$/.test(tags.tourism??''))return;
 return osmDeferredVisit(entity,tags,latitude,longitude);
}
