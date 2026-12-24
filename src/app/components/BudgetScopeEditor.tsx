import {useState} from 'react';
import {validateBudgetScope,type BudgetScope} from '../../utils/budgetScope';
import {currencyDecimals} from '../../utils/tripCurrency.mjs';

export default function BudgetScopeEditor({scope,currency,party,onSave}:{scope?:BudgetScope;currency:string;party:number;onSave:(next:BudgetScope|undefined,previous:string)=>boolean}){
 const [accommodation,setAccommodation]=useState(scope?.accommodation??'');
 const [airfare,setAirfare]=useState(scope?.airfare??'');
 const factor=10**currencyDecimals(currency);
 const [reserve,setReserve]=useState(scope?.reserve?String(scope.reserve.minor/factor):'');
 const [adults,setAdults]=useState(scope?.adults===undefined?'':String(scope.adults));
 const [children,setChildren]=useState(scope?.children===undefined?'':String(scope.children));
 const [mustDo,setMustDo]=useState(scope?.mustDo?.join('; ')??'');
 const [status,setStatus]=useState('');
 const [snapshot,setSnapshot]=useState(JSON.stringify(scope??null));
 return <form aria-label="Budget scope" onSubmit={event=>{
  event.preventDefault();
  const minor=Math.round(Number(reserve)*factor);
  if(reserve!==''&&(!Number.isSafeInteger(minor)||minor<0||minor>999999999999)){setStatus('Enter a valid reserve in the budget currency.');return;}
  const hasParty=adults!==''||children!=='';
  if(hasParty&&(adults===''||children===''||Number(adults)+Number(children)!==party)){setStatus('Adult and child counts must add up to the group size. Leave both blank if not specified.');return;}
  const requested=mustDo.split(';').map(x=>x.trim()).filter(Boolean);
  if(requested.length>8||requested.some(name=>name.length>120)){setStatus('Enter up to 8 names, separated by semicolons.');return;}
  const next=validateBudgetScope({accommodation,airfare,...(reserve!==''?{reserve:{currency,minor}}:{}),...(hasParty?{adults:Number(adults),children:Number(children)}:{}),...(requested.length?{mustDo:requested}:{})},currency,party);
  if(onSave(next,snapshot)){setSnapshot(JSON.stringify(next??null));setStatus('Budget scope saved. No payment or activity was changed.');}
  else setStatus('Budget scope changed or could not be saved. Reopen the latest trip before retrying.');
 }}>
  <p className="ww-small">Confirm which costs the group budget covers. Already paid does not mean outside the budget.</p>
  <label>Accommodation scope <select value={accommodation} onChange={e=>setAccommodation(e.target.value as typeof accommodation)}><option value="">Not confirmed</option><option value="included">Included in this budget</option><option value="excluded">Outside this budget</option><option value="prepaid">Already paid; inclusion not confirmed</option></select></label>
  <label>Return airfare scope <select value={airfare} onChange={e=>setAirfare(e.target.value as typeof airfare)}><option value="">Not confirmed</option><option value="included">Included in this budget</option><option value="excluded">Outside this budget</option><option value="prepaid">Already paid; inclusion not confirmed</option></select></label>
  <label>Emergency reserve ({currency}) <input type="number" min="0" step={1/factor} value={reserve} onChange={e=>setReserve(e.target.value)}/></label>
  <label>Adults (optional) <input type="number" min="0" max={party} step="1" value={adults} onChange={e=>setAdults(e.target.value)}/></label>
  <label>Children (optional) <input type="number" min="0" max={party} step="1" value={children} onChange={e=>setChildren(e.target.value)}/></label>
  <label>Must-do activities (optional) <input value={mustDo} maxLength={970} onChange={e=>setMustDo(e.target.value)} placeholder="Separate exact stop names with semicolons"/></label>
  <p className="ww-small">An exactly matched stop is protected in What If. Review unmatched requests and add them manually; they do not guarantee availability.</p>
  <button type="submit" className="ww-secondary">Save budget scope</button>
  {status&&<p role="status">{status}</p>}
 </form>;
}
