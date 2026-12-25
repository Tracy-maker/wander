import {describeWeather,packingTips,freshWeatherClock,freshWeatherDay} from '../src/utils/weatherData.mjs';
import {shiftDay,validDay} from '../src/utils/tripPlan.mjs';
import type {normalizeWeather} from '../src/utils/weatherData.mjs';

type Forecast=ReturnType<typeof normalizeWeather>;

const chinesePattern=/[\u4e00-\u9fff]/u;
const celsius=(n: number)=>Math.round(n)+'°C';
export function reportWeather(q: string,locationLabel: string|undefined,forecast: Forecast,tripDate?:string,receivedAt=new Date()): string{
 const zh=chinesePattern.test(q);
 const date=q.match(/\b\d{4}-\d{2}-\d{2}\b/u)?.[0];
 const offset=/\bthe day after tomorrow\b|后天/iu.test(q)?2:/\btomorrow\b|明天/iu.test(q)?1:/\btoday\b|今天/iu.test(q)?0:null;
 const dateNotSupported=offset===null&&!date&&/\b(?:tonight|weekend|week|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|next month|morning|afternoon|evening)\b|今晚|早上|下午|晚上|周[一二三四五六日天末]|星期|下周|下个月|\d{1,2}月\d{1,2}[日号]/iu.test(q);
 const clock=freshWeatherClock(forecast,receivedAt);
 if(!clock)throw Error('Weather observation is outdated or its local time could not be verified.');
 const forecastStart=clock.localDate;
 const effectiveDate=date||(offset!==null?(validDay(forecastStart)?shiftDay(forecastStart,offset):undefined):
  !dateNotSupported&&validDay(tripDate)&&!(/\b(?:right )?now\b|现在/iu.test(q))?tripDate:undefined);
 const when=effectiveDate?freshWeatherDay(forecast,effectiveDate,receivedAt):undefined;
 const label=locationLabel&&locationLabel!=='Current location'?locationLabel:(zh?'你选的位置':'your selected location');
 if(dateNotSupported||((effectiveDate||offset!==null)&&!when)){
  return zh?'这个时间没有可核实的天气数据。你可以问现在、明天，或给我一个具体日期。':"I don't have a verified forecast for that time. Try asking about right now, tomorrow, or a specific date.";
 }
 const pack=/\b(?:pack|packing|wear)\b|穿什么|带什么/iu.test(q);
 if(when){
  const parts=[when.low!=null&&when.high!=null?`${celsius(when.low)}–${celsius(when.high)}`:when.high!=null?(zh?'最高 ':'High ')+celsius(when.high):when.low!=null?(zh?'最低 ':'Low ')+celsius(when.low):null,
   when.rain!=null?(zh?`降水概率 ${when.rain}%`:`${when.rain}% chance of precipitation`):null].filter(Boolean);
  if(!parts.length)return zh?'这一天暂时没有可核实的天气数据。':"I don't have a verified forecast for that date.";
  // Packing advice for a future day must use that day, not the current temperature.
  const tip=pack&&when.low!=null?(when.low<12?(zh?' 带件保暖外套。':' Bring a warm layer.'):(zh?' 带件方便穿脱的薄外套。':' Pack a light layer you can take off.')):'';
  return zh?`${label}（${when.date}）：${parts.join('，')}。${tip}`:`${label} (${when.date}): ${parts.join(', ')}.${tip}`;
 }
 const current=forecast.current,code=current.code;
 const condition=describeWeather(code).label;
 const chineseConditions: Record<string,string>={'Clear sky':'晴','Partly cloudy':'局部多云',Overcast:'阴天',Fog:'雾','Rain or showers':'有雨或阵雨',Snow:'有雪',Thunderstorm:'雷暴'};
 const tip=pack?(zh?(current.feelsLike??current.temperature)<12?' 带件保暖外套。':' 带件方便穿脱的薄外套。':' '+packingTips(forecast)[0]):'';
 return zh?`${label}现在 ${celsius(current.temperature)}${chineseConditions[condition]?`，${chineseConditions[condition]}`:''}。${tip}`
  :`${label} is ${celsius(current.temperature)} right now${condition==='Weather unavailable'?'':`, ${condition.toLowerCase()}`}.${tip}`;
}
