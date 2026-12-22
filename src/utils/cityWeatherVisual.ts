// Reviewed, extensible archive-photo catalogue. No external search at runtime,
// no tracking or transfer of the visitor's coordinates to a photo provider.
type Phase='day'|'night';
type Photo={path:string;author:string;license:string;source:string};
type City={name:string;aliases:readonly string[];lat:number;lng:number;day?:Photo;night?:Photo};
const archive:readonly City[]=[
 {name:'Dalian',aliases:['Dalian','大连','大連'],lat:38.914,lng:121.614,
  day:{path:'cities/dalian-day.webp',author:'JesseW900',license:'CC BY 4.0',source:'https://commons.wikimedia.org/wiki/File:DalianSkyline.JPG'},
  night:{path:'cities/dalian-night.webp',author:'Super Wang',license:'CC BY-SA 4.0',source:'https://commons.wikimedia.org/wiki/File:Dalian_skyscrapers_at_night.jpg'}},
 {name:'Melbourne',aliases:['Melbourne','墨尔本','墨爾本'],lat:-37.814,lng:144.963,
  night:{path:'cities/melbourne-night.webp',author:'Maximus Lu',license:'CC0',source:'https://commons.wikimedia.org/wiki/File:City_of_Melbourne_Skyline_From_Docklands.JPG'}},
 {name:'Tokyo',aliases:['Tokyo','东京','東京'],lat:35.676,lng:139.650,
  day:{path:'cities/tokyo-day.webp',author:'╬ಠ益ಠ)',license:'CC0',source:'https://commons.wikimedia.org/wiki/File:2015-01-17_Skyline_in_Tokyo.jpg'}}
];
export function cityWeatherVisual(location:{lat:number;lng:number}|null,name:string|undefined,phase:Phase){
 if(!location||!name||!Number.isFinite(location.lat)||!Number.isFinite(location.lng))return null;
 const label=name.trim().split(/[,，]/,1)[0].trim().toLocaleLowerCase('en');
 const city=archive.find(c=>c.aliases.some(a=>a.toLocaleLowerCase('en')===label)
  &&Math.hypot((c.lat-location.lat)*111,(c.lng-location.lng)*111*Math.cos(c.lat*Math.PI/180))<=30);
 const photo=city?.[phase];
 return city&&photo?{...photo,city:city.name}:null;
}
// Geographic view only, not a forecast or live street camera. User-initiated link.
export function nasaCityView(location:{lat:number;lng:number}|null){
 if(!location||!Number.isFinite(location.lat)||!Number.isFinite(location.lng)||Math.abs(location.lat)>89||Math.abs(location.lng)>180)return null;
 const south=Math.max(-90,location.lat-1),north=Math.min(90,location.lat+1);
 const west=Math.max(-180,location.lng-1.5),east=Math.min(180,location.lng+1.5);
 return 'https://worldview.earthdata.nasa.gov/?v='+[west,south,east,north].map(n=>n.toFixed(2)).join(',');
}
