import {Link} from 'react-router-dom';
import {describeWeather} from '../../utils/weatherData.mjs';
import type {WeatherForecast} from '../../utils/weatherData.mjs';
import './trip-weather-view.css';

type Props={title:string;dateLabel:string;tripReturn:string|null;canReplan:boolean;pending:boolean;failed:boolean;
 tripDay:NonNullable<WeatherForecast['days']>[number]|undefined;hasForecast:boolean};
const value=(n:number|null|undefined,suffix:string)=>n==null?'—':Math.round(n)+suffix;
export default function TripDayWeather({title,dateLabel,tripReturn,canReplan,pending,failed,tripDay,hasForecast}:Props){
 const condition=describeWeather(tripDay?.code);
 const tips=tripDay?[
  tripDay.rain!=null&&tripDay.rain>=40?'Pack a rain layer or keep an indoor option.':null,
  tripDay.low!=null&&tripDay.low<=12?'Bring a warm layer for the cooler hours.':null,
  tripDay.high!=null&&tripDay.high>=28?'Plan a shaded break and bring water.':null,
  tripDay.uv!=null&&tripDay.uv>=3?'Pack sun protection.':null,
 ].filter(Boolean):[];
 return <section className="ww-panel ww-trip-day-weather" aria-labelledby="trip-day-weather-title">
  <div className="ww-trip-day-weather-head"><div><span className="ww-kicker">TRIP-DAY FORECAST</span>
   <h1 id="trip-day-weather-title">{title} · {dateLabel}</h1></div>
   {tripReturn&&<Link className="ww-secondary" to={tripReturn}>Back to this trip day</Link>}
  </div>
  {pending?<p role="status">Checking the forecast for this trip day…</p>:
   failed?<p>The forecast is temporarily unavailable. You can still open the trip day.</p>:
   tripDay?<><div className="ww-trip-day-weather-summary">
    <div className="ww-trip-day-condition"><span aria-hidden="true">{condition.icon}</span><strong>{condition.label}</strong></div>
    <dl><div><dt>High</dt><dd>{value(tripDay.high,'°C')}</dd></div><div><dt>Low</dt><dd>{value(tripDay.low,'°C')}</dd></div>
     <div><dt>Chance of rain</dt><dd>{value(tripDay.rain,'%')}</dd></div></dl>
   </div>{tips.length>0&&<ul>{tips.map(tip=><li key={tip}>{tip}</li>)}</ul>}</>:
   <p>No forecast for this date. {hasForecast?'Look for an update closer to the trip.':'The weather service did not return usable daily forecasts.'}</p>}
  {tripReturn&&canReplan&&<Link className="ww-link-button" to={tripReturn+'&review=weather'}>Review alternatives for this trip day</Link>}
 </section>;
}
