import {AGENDA_LABEL,AGENDA_PATH} from '../../utils/agendaNavigation';
import {useEffect} from 'react';
import {useLocation} from 'react-router-dom';
import {ESSENTIALS_CLOCK_PATH,ESSENTIALS_CURRENCY_PATH,ESSENTIALS_LABEL,ESSENTIALS_PATH} from '../../utils/travelEssentialsNavigation';

const publicPages:Record<string,[string,string]>={
 '/':['Explore your way','Find places worth visiting, plan your days on a map, and keep track of what your trip costs.'],
 '/attractions':['Explore nearby places','Find things to see, places to eat, and travel essentials by city.'],
 '/maps':['Food and places','Find places to eat and things to do by city.'],
 [AGENDA_PATH]:[AGENDA_LABEL,'Find local events and holidays by city and date.'],
 '/weather':['Weather','See local weather and forecasts for your selected city.'],
 [ESSENTIALS_PATH]:[ESSENTIALS_LABEL,'Check the forecast, world time and reference exchange rates.'],
 [ESSENTIALS_CLOCK_PATH]:['World Clock · '+ESSENTIALS_LABEL,'Compare local times in different cities.'],
 [ESSENTIALS_CURRENCY_PATH]:['Currency · '+ESSENTIALS_LABEL,'Check exchange rates and compare currencies.'],
 '/time':['World Clock','Compare local times in different cities.'],
 '/currency':['Currency','Check exchange rates and compare currencies.'],
 '/privacy':['Data Privacy Notice','See what stays on your device, what you share with travel services, and how to manage your data.'],
 '/security':['Report a security issue','Tell us privately if you notice a security or privacy concern while using WanderWhiz.'],
 '/data-sources':['Data Sources','Understand travel information providers, coverage, freshness and verification limits.'],
 '/price-transparency':['Price Transparency','Distinguish budgets, estimates, published prices, actual payments and reference exchange rates.'],
 '/terms':['Terms of Use','Read the draft terms of use for WanderWhiz, pending owner and legal review.'],
 '/help':['User Guide','Learn how to explore places, build an itinerary and log expenses.'],
};
export default function TravelPageMetadata(){
 const {pathname}=useLocation();
 useEffect(()=>{
  const page=publicPages[pathname]??(pathname.startsWith('/trip')?['My Trip','Plan your days, manage saved places, and track travel spending on this device.']:publicPages['/']);
  document.title=pathname==='/'?'WanderWhiz — '+page[0]:page[0]+' | WanderWhiz';
  document.querySelector('meta[name="description"]')?.setAttribute('content',page[1]);
 },[pathname]);
 return null;
}
