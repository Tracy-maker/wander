export const ESSENTIALS_PATH='/travel-essentials';
export const ESSENTIALS_CLOCK_PATH=ESSENTIALS_PATH+'/world-clock';
export const ESSENTIALS_CURRENCY_PATH=ESSENTIALS_PATH+'/currency';
export const ESSENTIALS_LABEL='Travel Essentials';

export function essentialsTool(pathname:string){
 const path=pathname.replace(/\/$/,'').toLowerCase();
 if(path==='/currency'||path===ESSENTIALS_CURRENCY_PATH)return 'currency';
 if(path==='/time'||path===ESSENTIALS_CLOCK_PATH)return 'clock';
 if(path==='/weather'||path===ESSENTIALS_PATH)return 'weather';
 return null;
}
