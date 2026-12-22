import type {ExpenseCategory} from './tripPlan.mjs';
const groups='AED:AE;AFN:AF;ALL:AL;AMD:AM;AOA:AO;ARS:AR;AUD:AU,CC,CX,HM,KI,NF,NR,TV;AWG:AW;AZN:AZ;BAM:BA;BBD:BB;BDT:BD;BHD:BH;BIF:BI;BMD:BM;BND:BN;BOB:BO;BRL:BR;BSD:BS;BWP:BW;BYN:BY;BZD:BZ;CAD:CA;CDF:CD;CHF:CH,LI;CLP:CL;CNY:CN;COP:CO;CRC:CR;CUP:CU;CVE:CV;CZK:CZ;DJF:DJ;DKK:DK,FO,GL;DOP:DO;DZD:DZ;EGP:EG;ERN:ER;ETB:ET;EUR:AD,AT,AX,BE,BG,BL,CY,DE,EA,EE,ES,EU,FI,FR,GF,GP,GR,HR,IC,IE,IT,LT,LU,LV,MC,ME,MF,MQ,MT,NL,PM,PT,RE,SI,SK,SM,TF,VA,XK,YT;FJD:FJ;FKP:FK;GBP:GB,GG,GS,IM,JE,TA;GEL:GE;GHS:GH;GIP:GI;GMD:GM;GNF:GN;GTQ:GT;GYD:GY;HKD:HK;HNL:HN;HTG:HT;HUF:HU;IDR:ID;ILS:IL,PS;INR:BT,IN;IQD:IQ;IRR:IR;ISK:IS;JMD:JM;JOD:JO;JPY:JP;KES:KE;KGS:KG;KHR:KH;KMF:KM;KPW:KP;KRW:KR;KWD:KW;KYD:KY;KZT:KZ;LAK:LA;LBP:LB;LKR:LK;LRD:LR;LYD:LY;MAD:EH,MA;MDL:MD;MGA:MG;MKD:MK;MMK:MM;MNT:MN;MOP:MO;MRU:MR;MUR:MU;MVR:MV;MWK:MW;MXN:MX;MYR:MY;MZN:MZ;NGN:NG;NIO:NI;NOK:BV,NO,SJ;NPR:NP;NZD:CK,NU,NZ,PN,TK;OMR:OM;PAB:PA;PEN:PE;PGK:PG;PHP:PH;PKR:PK;PLN:PL;PYG:PY;QAR:QA;RON:RO;RSD:RS;RUB:RU;RWF:RW;SAR:SA;SBD:SB;SCR:SC;SDG:SD;SEK:SE;SGD:SG;SHP:AC,SH;SLE:SL;SOS:SO;SRD:SR;SSP:SS;STN:ST;SYP:SY;SZL:SZ;THB:TH;TJS:TJ;TMT:TM;TND:TN;TOP:TO;TRY:TR;TTD:TT;TWD:TW;TZS:TZ;UAH:UA;UGX:UG;USD:AS,BQ,DG,EC,FM,GU,IO,MH,MP,PR,PW,SV,TC,TL,UM,US,VG,VI;UYU:UY;UZS:UZ;VES:VE;VND:VN;VUV:VU;WST:WS;XAF:CF,CG,CM,GA,GQ,TD;XCD:AG,AI,DM,GD,KN,LC,MS,VC;XCG:CW,SX;XOF:BF,BJ,CI,GW,ML,NE,SN,TG;XPF:NC,PF,WF;YER:YE;ZAR:LS,NA,ZA;ZMW:ZM;ZWG:ZW';
const byCountry: Record<string,string>=Object.fromEntries(groups.split(';').flatMap(row=>{const [currency,countries]=row.split(':');return countries.split(',').map(c=>[c,currency]);}));
export const COUNTRY_CODES=Object.keys(byCountry);
export const LOCAL_CURRENCIES=[...new Set([...Object.values(byCountry),'BGN','ANG'])].sort();
export const currencyForCountry=(country: unknown)=>Object.hasOwn(byCountry,String(country||'').toUpperCase())?byCountry[String(country).toUpperCase()]:null;
// The existing ledger writes IDR with two decimal places. A browser ICU
// update can report zero, but must not redefine the unit of this stored data.
export const currencyDecimals=(c: string): number=>c.toUpperCase()==='IDR'?2:new Intl.NumberFormat('en',{style:'currency',currency:c}).resolvedOptions().maximumFractionDigits??2;
// Reference amounts are already in major units (for example, 12.50 AUD).
// Leave stored ledger amounts and their minor-unit formatting to tripPlan.
export const formatReferenceCurrency=(amount: number,currency: string)=>
 new Intl.NumberFormat('en-AU',{style:'currency',currency,currencyDisplay:'code'}).format(amount);
export const EXPENSE_EXAMPLES: Record<string, [string,string]>={Food:['Lunch, ramen or coffee','Meal'],Groceries:['Supermarket','Groceries'],Tickets:['Museum admission','Entry ticket'],Transport:['Train or taxi','Transport'],Fuel:['Petrol or charging','Fuel'],Accommodation:['Hotel stay','Accommodation'],Shopping:['Souvenirs or clothing','Shopping'],'Travel fees':['Baggage, SIM or ATM fee','Travel fee'],Other:['Laundry or miscellaneous','Other expense']};
export const expenseName=(name: unknown,category: string)=>String(name||'').trim().slice(0,100)||(EXPENSE_EXAMPLES[category]||EXPENSE_EXAMPLES.Other)[1];

export const EXPENSE_TYPES: Record<ExpenseCategory,string[]>={
 Food:['Meal','Breakfast','Lunch','Dinner','Rice','Noodles','Snack','Coffee','Tea','Drink'],
 Groceries:['Groceries','Supermarket','Market','Drinking water'],
 Tickets:['Entry ticket','Park admission','Museum admission','Gallery admission','Concert','Tour','Activity'],
 Transport:['Transport','Train','Bus','Taxi','Flight','Parking','Rental car','Toll'],
 Fuel:['Fuel','Petrol','Diesel','EV charging'],
 Accommodation:['Accommodation','Hotel','Hostel','Apartment','Camping'],
 Shopping:['Shopping','Souvenir','Clothing','Gift'],
 'Travel fees':['Travel fee','Baggage fee','Visa fee','ATM fee','Travel insurance','SIM or internet'],
 Other:['Other expense','Laundry']
};
export function expenseTypeName(category: ExpenseCategory,detail: string){
 const choices=EXPENSE_TYPES[category]||EXPENSE_TYPES.Other;
 return choices.includes(detail)?detail:choices[0];
}
