import type {EventCity} from './eventCities.mjs';

// Editorial summaries from public visitor guides, not generated per trip.
// Only keys matching a known city AND country can display a brief.
const briefs={
 'JP:tokyo':{
  heading:'A little Tokyo',
  intro:'Walk through the old lanes around Sensō-ji in Asakusa, then head to Tsukishima for monjayaki cooked on a tabletop griddle.',
  details:[
   ['Culture','Start at Kaminarimon gate and follow Nakamise’s little shops and snack stalls to Sensō-ji.','https://www.gotokyo.org/en/destinations/eastern-tokyo/asakusa/'],
   ['Local food','Try Edomae sushi or a shared serving of monjayaki, a savoury Tokyo speciality.','https://www.gotokyo.org/en/see-and-do/drinking-and-dining/tokyo-local-food/index.html'],
   ['Good to know','At train platforms, queue to the side and let people off before you board.','https://www.japan.travel/en/guide/understanding-and-mastering-japanese-manners-and-etiquette/'],
  ],
 },
 'AU:melbourne':{
  heading:'A little Melbourne',
  intro:'Explore Melbourne through its coffee lanes, street art and markets, with First Peoples’ art and stories at the Koorie Heritage Trust.',
  details:[
   ['Culture','Find the Koorie Heritage Trust at Fed Square, by the Birrarung (Yarra River).','https://www.visitmelbourne.com/regions/Melbourne/see-and-do/art-and-culture/Architecture-and-design/Federation-Square'],
   ['Local food','Stop for coffee in Centre Place or try a hot jam doughnut at Queen Victoria Market.','https://www.visitvictoria.com/regions/melbourne/see-and-do/art-and-culture/public-art/melbournes-best-street-art'],
   ['Neighbourhood feel','Take the lanes and historic arcades between the main streets rather than staying on the big roads.','https://whatson.melbourne.vic.gov.au/things-to-do/walks/arcades-and-lanes'],
  ],
 },
} as const;
export function destinationBrief(city:Pick<EventCity,'country'|'name'>|null){
 if(!city)return null;
 const key=city.country.toUpperCase()+':'+city.name.split(',')[0].trim().toLowerCase();
 return Object.hasOwn(briefs,key)?briefs[key as keyof typeof briefs]:null;
}
