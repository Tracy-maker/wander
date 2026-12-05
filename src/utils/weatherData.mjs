export function describeWeather(code){
 if(code===0)return {label:'Clear sky',icon:'☀'};
 if([1,2,3].includes(code))return {label:code===3?'Overcast':'Partly cloudy',icon:'⛅'};
 if([45,48].includes(code))return {label:'Fog',icon:'≋'};
 if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code))return {label:'Rain or showers',icon:'☔'};
 if([71,73,75,77,85,86].includes(code))return {label:'Snow',icon:'❄'};
 if([95,96,99].includes(code))return {label:'Thunderstorm',icon:'ϟ'};
 return {label:'Weather unavailable',icon:'—'};
}
const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
export function normalizeWeather(data){
 const c=data?.current,d=data?.daily;
 if(!c||!Array.isArray(d?.time)||finite(c.temperature_2m)===null)throw Error('Weather provider returned an incomplete forecast.');
 return {timezone:data.timezone||'UTC',current:{time:c.time,temperature:c.temperature_2m,feelsLike:finite(c.apparent_temperature),humidity:finite(c.relative_humidity_2m),wind:finite(c.wind_speed_10m),code:finite(c.weather_code),isDay:c.is_day===1},days:d.time.map((date,i)=>({date,high:finite(d.temperature_2m_max?.[i]),low:finite(d.temperature_2m_min?.[i]),rain:finite(d.precipitation_probability_max?.[i]),code:finite(d.weather_code?.[i]),uv:finite(d.uv_index_max?.[i]),sunrise:d.sunrise?.[i]||null,sunset:d.sunset?.[i]||null}))};
}
export function travelAdvice(weather){
 if(!weather?.current)return [];
 const c=weather.current,d=weather.days?.[0]||{},t=c.feelsLike??c.temperature;
 const lo=d.low??t,hi=d.high??t,r=d.rain,uv=d.uv,wind=c.wind,wet=[51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(c.code)||r>=40;
 const clothing=t<0?'Insulated coat, thermal base layers, gloves, scarf and warm socks.':t<10?'Pack a warm layer: sweater, insulated jacket, long trousers and closed shoes.':t<18?'Long-sleeve top, light sweater or fleece, long trousers and comfortable walking shoes.':t<25?'Breathable T-shirt, light trousers or skirt, and a removable light jacket.':'Loose, lightweight breathable clothing, a sun hat and comfortable shoes.';
 const layers=hi-lo>=8?'Temperatures vary by '+Math.round(hi-lo)+'°C today; take a removable layer for morning and evening.':lo<10?'Keep a warmer layer for the coolest part of the day.':'Dress in removable layers for changing conditions.';
 const rain=wet?'Pack an umbrella or waterproof rain jacket, water-resistant shoes and a dry bag for electronics.':r===null||r===undefined?'Rain probability is unavailable; check the forecast before leaving.':r>=20?'Consider a compact umbrella if you will be outside for long.':'Rain risk is low in this forecast; a lightweight backup layer is useful.';
 const sun=uv===null||uv===undefined?'Check the local UV index; pack sunscreen, sunglasses and a hat for outdoor time.':uv>=3?'UV index '+uv.toFixed(1)+': use broad-spectrum sunscreen, sunglasses, a hat and shade.':'UV index '+uv.toFixed(1)+': consider sun protection for prolonged outdoor time.';
 const plan=[95,96,99].includes(c.code)?'Thunderstorms are indicated. Check official warnings, avoid exposed areas and plan indoor alternatives.':wind>=35?'Strong winds: check conditions before exposed outdoor activities; use a hood instead of an umbrella.':wet?'Plan flexible indoor stops such as museums, cafés and covered markets. Check local warnings before outings.':hi>=30?'Schedule strenuous activities for cooler hours, take water and rest in shade.':'Comfortable walking shoes, water and a charged phone are useful for sightseeing.';
 const items=[{title:'What to wear',icon:'🧥',text:clothing+' '+layers},{title:'Rain and footwear',icon:'☔',text:rain},{title:'Sun and essentials',icon:'🧴',text:sun+' Carry a refillable water bottle and power bank.'},{title:'Plan your day',icon:'🧭',text:plan}];
 return items;
}
export function packingTips(weather){
 const tips=travelAdvice(weather);
 return tips.length?tips.map(t=>t.text):['Choose a destination to see weather-aware travel tips.'];
}
