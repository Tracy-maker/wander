import {CURRENCIES} from './tripPlan.mjs';
import type {Expense} from './tripPlan.mjs';

type CurrencySuggestion = {code:string};
type SpendingCurrencyInputs = {
 day:string;
 suggestions:readonly CurrencySuggestion[];
 priorSuggestions:readonly CurrencySuggestion[];
 trackerChoices:Readonly<Record<string,string>>;
 priorDate:string;
 paymentChoice:{date:string;code:string}|null;
 expenses:readonly Pick<Expense,'day'|'currency'>[];
 defaultCurrency:string;
};

// Limits can carry forward; the payment currency must still match the receipt.
export function resolveSpendingCurrencies({
 day,suggestions,priorSuggestions,trackerChoices,priorDate,paymentChoice,expenses,defaultCurrency,
}:SpendingCurrencyInputs){
 const priorChoice=trackerChoices[priorDate];
 const priorLocalCode=priorSuggestions.length===1?priorSuggestions[0].code:'';
 const sameTripCurrency=suggestions.length===1&&[priorLocalCode,priorChoice].includes(suggestions[0].code);
 const noPlannedCurrency=suggestions.length===0&&priorSuggestions.length===0;
 const carryCurrency=priorChoice&&(sameTripCurrency||noPlannedCurrency)?priorChoice:'';
 const trackerCurrency=trackerChoices[day]||carryCurrency||defaultCurrency;

 const multipleCurrencies=suggestions.length>1;
 const recentReceiptCurrency=expenses.reduce((last,receipt)=>receipt.day===day&&CURRENCIES.includes(receipt.currency)?receipt.currency:last,'');
 const paidCurrency=(paymentChoice?.date===day?paymentChoice.code:'')||
  (multipleCurrencies?'':recentReceiptCurrency||(suggestions.length===1?suggestions[0].code:defaultCurrency));

 return {trackerCurrency,paidCurrency,multipleCurrencies};
}
