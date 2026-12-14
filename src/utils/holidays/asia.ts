import {cityKey,holidayRows} from './types.ts';
import type {HolidayCity,HolidaySeed} from './types.ts';

type Year='2026'|'2027';
type Calendar={country:string;zones:string[];cities?:string[];scope:string;sources:[string,string];dates:[HolidaySeed[],HolidaySeed[]]};
const period=(month:number,start:number,end:number,name:string):HolidaySeed[]=>
 Array.from({length:end-start+1},(_,i)=>[
  String(month).padStart(2,'0')+'-'+String(start+i).padStart(2,'0'),name,'period',
  'Part of the published national holiday break. Check the official notice for make-up workdays.',
 ]);
const calendars:Calendar[]=[
 {country:'CN',zones:['Asia/Shanghai','Asia/Chongqing','PRC','Asia/Chungking','Asia/Harbin'],scope:'Mainland China',sources:['https://www.beijing.gov.cn/zhengce/zhengcefagui/202511/t20251104_4258873.html','https://www.dxh.gov.cn/ZWGK/zc_zwgk/ZFWJ/TZGG/202611/t20261106_2875104.shtml'],dates:[
  [...period(1,1,3,'New Year holiday'),...period(2,15,23,'Spring Festival'),...period(4,4,6,'Qingming Festival'),...period(5,1,5,'Labour Day holiday'),...period(6,19,21,'Dragon Boat Festival'),...period(9,25,27,'Mid-Autumn Festival'),...period(10,1,7,'National Day holiday')],
  [...period(1,1,3,'New Year holiday'),...period(2,5,13,'Spring Festival'),...period(4,3,5,'Qingming Festival'),...period(5,1,5,'Labour Day holiday'),['06-09','Dragon Boat Festival'],['09-15','Mid-Autumn Festival'],...period(10,1,7,'National Day holiday')]]},

 {country:'JP',zones:['Asia/Tokyo'],scope:'Japan',sources:['https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html','https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html'],dates:[
  [['01-01','New Year’s Day'],['01-12','Coming of Age Day'],['02-11','National Foundation Day'],['02-23','Emperor’s Birthday'],['03-20','Vernal Equinox Day'],['04-29','Shōwa Day'],['05-03','Constitution Memorial Day'],['05-04','Greenery Day'],['05-05','Children’s Day'],['05-06','Constitution Memorial Day (observed)','observed'],['07-20','Marine Day'],['08-11','Mountain Day'],['09-21','Respect for the Aged Day'],['09-22','Public holiday between two national holidays'],['09-23','Autumnal Equinox Day'],['10-12','Sports Day'],['11-03','Culture Day'],['11-23','Labour Thanksgiving Day']],
  [['01-01','New Year’s Day'],['01-11','Coming of Age Day'],['02-11','National Foundation Day'],['02-23','Emperor’s Birthday'],['03-21','Vernal Equinox Day'],['03-22','Vernal Equinox Day (observed)','observed'],['04-29','Shōwa Day'],['05-03','Constitution Memorial Day'],['05-04','Greenery Day'],['05-05','Children’s Day'],['07-19','Marine Day'],['08-11','Mountain Day'],['09-20','Respect for the Aged Day'],['09-23','Autumnal Equinox Day'],['10-11','Sports Day'],['11-03','Culture Day'],['11-23','Labour Thanksgiving Day']]]},
 {country:'SG',zones:['Asia/Singapore'],scope:'Singapore',sources:['https://www.mom.gov.sg/newsroom/press-releases/2025/0616-public-holidays-for-2026','https://www.mom.gov.sg/newsroom/press-releases/2026/0618-public-holidays-for-2027'],dates:[
  [['01-01','New Year’s Day'],['02-17','Lunar New Year'],['02-18','Lunar New Year'],['03-21','Hari Raya Puasa'],['04-03','Good Friday'],['05-01','Labour Day'],['05-27','Hari Raya Haji'],['05-31','Vesak Day'],['06-01','Vesak Day (observed)','observed'],['08-09','National Day'],['08-10','National Day (observed)','observed'],['11-08','Deepavali','public','The Hindu festival of lights.'],['11-09','Deepavali (observed)','observed'],['12-25','Christmas Day']],
  [['01-01','New Year’s Day'],['02-06','Lunar New Year'],['02-07','Lunar New Year'],['02-08','Lunar New Year (observed)','observed'],['03-10','Hari Raya Puasa'],['03-26','Good Friday'],['05-01','Labour Day'],['05-17','Hari Raya Haji'],['05-20','Vesak Day'],['08-09','National Day'],['10-28','Deepavali','public','The Hindu festival of lights.'],['12-25','Christmas Day']]]},
 {country:'HK',zones:['Asia/Hong_Kong'],scope:'Hong Kong general holidays',sources:['https://www.gld.gov.hk/egazette/english/gazette/file.php?extra=0&no=20&number=2965&type=0&vol=29&year=2025','https://www.info.gov.hk/gia/general/202605/15/P2026051400300.htm'],dates:[
  [['04-06','Easter Monday'],['04-07','Additional general holiday','observed','A replacement general holiday after the Ching Ming and Easter holidays overlapped.'],['12-25','Christmas Day']],
  [['02-06','Lunar New Year'],['02-08','Lunar New Year'],['02-09','Lunar New Year (observed)','observed'],['12-25','Christmas Day'],['12-27','First weekday after Christmas','observed']]]},
 {country:'ID',zones:['Asia/Jakarta','Asia/Makassar','Asia/Jayapura','Asia/Pontianak'],scope:'Indonesia',sources:['https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026','https://setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2027'],dates:[
  [['03-19','Nyepi','public','The Balinese Hindu New Year and a day of silence. Check local travel and opening arrangements.'],['08-17','Independence Day']],
  [['03-08','Nyepi','public','The Balinese Hindu New Year and a day of silence. Check local travel and opening arrangements.'],['08-17','Independence Day']]]},
 {country:'KR',zones:['Asia/Seoul'],scope:'South Korea',sources:['https://www.kasa.go.kr/prog/plcyBrf/brief/kor/sub01_01_04/view.do?plcyBrfNo=202','https://m.korea.kr/briefing/pressReleaseView.do?newsId=156768474'],dates:[
  [['08-15','Liberation Day'],['08-17','Liberation Day (observed)','observed']],
  [['02-06','Seollal'],['02-07','Seollal'],['02-08','Seollal'],['02-09','Seollal (observed)','observed'],['07-17','Constitution Day'],['07-19','Constitution Day (observed)','observed'],['12-25','Christmas Day'],['12-27','Christmas Day (observed)','observed']]]},
 {country:'TH',zones:['Asia/Bangkok'],scope:'Thailand',sources:['https://www.bot.or.th/en/financial-institutions-holiday.html','https://datacenter.dmh.go.th/DTC/HolidayShow.aspx'],dates:[
  [['04-13','Songkran','public','The Thai New Year, celebrated over several days.'],['04-14','Songkran'],['04-15','Songkran']],
  [['02-22','Makha Bucha (observed)','observed'],['04-06','Chakri Memorial Day'],['04-13','Songkran','public','The Thai New Year, celebrated over several days.'],['04-14','Songkran'],['04-15','Songkran']]]},
 {country:'MY',zones:['Asia/Kuala_Lumpur'],cities:['kuala lumpur'],scope:'Kuala Lumpur, Malaysia',sources:['https://docs.jpa.gov.my/docs/akhbar/2026/siaran_media08012026.pdf','https://www.kabinet.gov.my/hari-kelepasan-am/'],dates:[
  [['02-01','Federal Territory Day'],['02-01','Thaipusam'],['02-02','Federal Territory Day / Thaipusam (observed)','limited','This observed day is confirmed for government staff. Other schedules may differ.']],
  [['01-22','Thaipusam'],['02-01','Federal Territory Day']]]},
 {country:'TH',zones:['Asia/Bangkok'],cities:['bangkok'],scope:'Thai government offices',sources:['https://www.thaigov.go.th/th/news/171072','https://www.thaigov.go.th/th/news/171072'],dates:[
  [['12-16','Special government holiday','limited','Applies to government offices. Private businesses were not required to close.']],[]]},
 {country:'IN',zones:['Asia/Kolkata','Asia/Calcutta'],cities:['mumbai'],scope:'Maharashtra, India',sources:['https://mmrda.maharashtra.gov.in/en/public-holidays','https://mmrda.maharashtra.gov.in/en/public-holidays'],dates:[
  [['05-01','Maharashtra Day'],['09-14','Ganesh Chaturthi']],[]]},
 {country:'IN',zones:['Asia/Kolkata','Asia/Calcutta'],cities:['new delhi','delhi'],scope:'National Capital Territory of Delhi',sources:['https://egazette.gov.in/WriteReadData/2026/278723.pdf','https://egazette.gov.in/'],dates:[
  [['12-14','Delhi government holiday','limited','Applies to Delhi government offices, bodies and institutions. It is not an India-wide closure.']],[]]},
];
export function asianHolidays(city:HolidayCity,year:Year){
 return calendars.filter(p=>p.country===city.country&&p.zones.includes(city.zone)&&(!p.cities||p.cities.includes(cityKey(city))))
  .flatMap(p=>holidayRows(year,p.dates[year==='2026'?0:1],p.scope,p.sources[year==='2026'?0:1]));
}
