// Map fields alone are not proof. Keep the original evidence together, so
// merging a name/photo/fee from a separate listing cannot certify a visit.
export type MappedRainVisit={entity:string;hours:string;hoursChecked:string;feeChecked:string;latitude:number;longitude:number};
const entityPattern=/^(?:node|way|relation)\/[1-9]\d{0,14}$/;
const day=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
export function osmRainVisit(entity:string,tags:Readonly<Partial<Record<string,string>>>|undefined,latitude:number|undefined,longitude:number|undefined):MappedRainVisit|undefined{
 if(!entityPattern.test(entity)||latitude===undefined||longitude===undefined||
  !Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180||!tags||tags.indoor!=='yes'||tags.fee!=='no'||
  !/^(?:museum|gallery|aquarium|attraction)$/.test(tags.tourism??'')||
  !['','yes','public'].includes(tags.access??'')||tags['access:conditional']||tags['fee:conditional']||
  !['','no'].includes(tags.reservation??'')||tags.disused==='yes'||tags.abandoned==='yes'||tags.construction||
  tags['opening_hours:signed']==='no'||!tags.opening_hours||tags.opening_hours.length>120||
  !day(tags['check_date:opening_hours'])||!day(tags['check_date:fee']))return;
 // Do not turn an undated listing or an unspecified "last checked" field into
 // proof of either opening hours or general admission.
 return {entity,hours:tags.opening_hours,hoursChecked:tags['check_date:opening_hours'],feeChecked:tags['check_date:fee'],latitude,longitude};
}
