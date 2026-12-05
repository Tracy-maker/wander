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
 return {timezone:data.timezone||'UTC',current:{time:c.time,temperature:c.temperature_2m,feelsLike:finite(c.apparent_temperature),humidity:finite(c.relative_humidity_2m),wind:finite(c.wind_speed_10m),code:finite(c.weather_code),isDay:c.is_day===1},days:d.time.map((date,i)=>({date,high:finite(d.temperature_2m_max?.[i]),low:finite(d.temperature_2m_min?.[i]),rain:finite(d.precipitation_probability_max?.[i]),code:finite(d.weather_code?.[i]),sunrise:d.sunrise?.[i]||null,sunset:d.sunset?.[i]||null}))};
}
export function packingTips(weather){
 if(!weather?.current)return ['Choose a destination to see weather-aware travel tips.'];
 const t=weather.current.temperature,r=weather.days[0]?.rain;
 const tips=[t<10?'Pack a warm layer.':t>=28?'Bring water and lightweight clothing.':'Pack a light layer for changes in temperature.'];
 if(r!==null&&r!==undefined&&r>=40)tips.push('Pack an umbrella or rain jacket.');
 if([95,96,99].includes(weather.current.code))tips.push('Check local official weather warnings before outdoor plans.');
 if(weather.current.wind!==null&&weather.current.wind>=35)tips.push('Check conditions before exposed outdoor activities.');
 return tips;
}
