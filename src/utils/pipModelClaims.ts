// A model-only suggestion cannot establish a dated event or a guaranteed
// fare, price or reservation. These narrowly scoped checks are supplementary
// to the reviewed source/price boundary, not a general fact verifier.
const eventWords=/\b(?:events?|concerts?|festivals?|gigs?|performances?|exhibitions?)\b|活动|演出|音乐会|音乐节|节庆|展览/iu;
const eventVenues=/\b(?:concert|festival|event|exhibition)\s+(?:hall|cent(?:re|er)|venue|museum|grounds)\b/giu;
const naturalDate=/\b(?:tomorrow|today|tonight|this (?:weekend|evening|week)|next (?:week|month|weekend)|upcoming|\d{4}-\d{2}-\d{2})\b|\b(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?)\b|\d{1,2}月\d{1,2}[日号]|今天|今晚|明天|这周|下周/iu;
export const datedModelEvent=(text:string)=>eventWords.test(text.replace(eventVenues,''))&&naturalDate.test(text);

export const unsupportedModelGuarantee=(text:string)=>/\b(?:guaranteed|confirmed|verified)\s+(?:free\s+(?:entry|admission|tickets?)|(?:AUD|USD|JPY|CNY|EUR|GBP)\s*\d|[$¥€£]\s*\d)|\b(?:tickets?|passes?|fares?|prices?|bookings?|reservations?|hotels?|entry|admission|availability)\s+(?:(?:is|are|was|were|has been|have been)\s+)?(?:guaranteed|confirmed)(?=\s+(?:free|(?:AUD|USD|JPY|CNY|EUR|GBP)\s*\d|[$¥€£]\s*\d))|(?:^|[.!?。！？\n])\s*(?:(?:your|the)\s+)?(?:(?:hotel|flight|room)\s+)?(?:tickets?|passes?|fares?|prices?|booking|reservation|availability)\s+(?:(?:is|are|was|were|has been|have been)\s+)?(?:guaranteed|confirmed)\b|(?:保证|确保|已确认)\s*(?:免费(?:入场|门票)|票价|车费|有票)|(?:票价|车费|门票|预订)\s*(?:保证|已确认)\s*(?:免费|\d)/iu.test(text);

// Free-model prose has no opening-hours source. Detect concrete schedules
// even when embedded in otherwise helpful advice; ordinary reminders and
// suggested arrival times are not opening-hours claims.
const openingClock=/\b(?:reopens?|opens?|opening(?:\s+hours?)?|closes?|closing(?:\s+time)?|last\s+(?:entry|admission)|(?:is|are)\s+(?:open|closed))\b[^.!?;\n]{0,65}(?:\b\d{1,2}(?::\d{2}|\s*(?:a\.?m\.?|p\.?m\.?)\b)|\b(?:midnight|noon)\b)|(?:营业时间|开放时间|开门|关门|闭馆|最后入场)[^。！？；\n]{0,25}(?:\d{1,2}[:：]\d{2}|\d{1,2}\s*[点时])/iu;
const openingDays=/\b(?:closed|not open)\s+(?:on\s+)?(?:(?:every|all)\s+)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)s?\b|(?:每周|每星期|周|星期)[一二三四五六日天](?:不开放|休馆|闭馆|关闭)/iu;
export const unsupportedOpeningHours=(text:string)=>openingClock.test(text)||openingDays.test(text);

// Only keep the leading place/meal idea if a clear suffix can be separated.
// Do not carry unverifiable certainty or a quoted price into a saved title.
export function neutralModelTitle(title:string){
 if(!unsupportedModelGuarantee(title))return title;
 const index=title.search(/\b(?:guaranteed|confirmed|verified)\b|保证|确保|已确认/iu);
 const idea=title.slice(0,index).trim().replace(/[,:;·–—-]+$/u,'').trim();
 return idea.length>=3&&!/\b(?:is|are|was|were|been)\s*$|[$¥€£]|\b(?:AUD|USD|JPY|CNY|EUR|GBP)\s*\d/iu.test(idea)
  ?idea.slice(0,162)+' · verify details':'Activity idea · verify details';
}
