import {GIFTS,currencyForCountry} from '../src/utils/supportMoney.mjs';
const labels={card:'Credit / debit card',paypal:'PayPal',wallet:'Digital wallet',alipay:'Alipay',wechat:'WeChat Pay',hosted:'Hosted checkout'};
const trusted=['buy.stripe.com','checkout.stripe.com','paypal.com','www.paypal.com','ko-fi.com','buymeacoffee.com','www.buymeacoffee.com'];
export function checkoutUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&trusted.includes(u.hostname)&&!u.username&&!u.password&&!u.port?u.href:null;}catch{return null;}}
export function supportOptions(country,raw){
 const currency=currencyForCountry(country),checkouts={};let config;
 try{config=JSON.parse(raw||'{}');}catch{config={};}
 for(const c of Object.keys(GIFTS)){if(!Array.isArray(config?.[c]))continue;const seen=new Set();for(const row of config[c].slice(0,12)){const url=checkoutUrl(row?.url),method=row?.method;if(!url||!Object.hasOwn(labels,method)||seen.has(method))continue;seen.add(method);(checkouts[c]??=[]).push({method,label:labels[method],url});}}
 return {currency,checkouts};
}
