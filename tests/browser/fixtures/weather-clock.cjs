// Synthetic observation timestamps in each requested clock's local zone.
function fixtureWeatherClock(forecast,url,instant){
 const lat=Number(url.searchParams.get('latitude')),lng=Number(url.searchParams.get('longitude'));
 const timezone=lat>50&&Math.abs(lng)<5?'Europe/London':lat>39&&lng< -70&&lng> -80?'America/New_York':lat>30&&lng>130&&lng<145?'Asia/Tokyo':lat>40&&lat<43&&lng>10&&lng<14?'Europe/Rome':forecast.timezone;
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(instant);
 const part=name=>parts.find(row=>row.type===name).value;
 const localDay=part('year')+'-'+part('month')+'-'+part('day');
 const initial=forecast.current.time.slice(0,10);
 const days=(forecast.daily?.time??[]).map(day=>{
  const offset=(Date.parse(day)-Date.parse(initial))/86400000;
  const date=new Date(localDay+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+offset);return date.toISOString().slice(0,10);
 });
 return {...forecast,timezone,current:{...forecast.current,time:localDay+'T'+part('hour')+':'+part('minute')},daily:{...forecast.daily,time:days}};
}
module.exports={fixtureWeatherClock};
