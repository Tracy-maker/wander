// A deliberately narrow, deterministic privacy boundary for obvious personal identifiers.
// It is not a general PII classifier: leave private notes out of Pip altogether.
const email=/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/u;
const credential=/\b(?:password|passcode|api[ -]?key|access token|auth token|passport (?:number|no\.?|id)|booking (?:reference|confirmation(?: number)?|code)|reservation (?:reference|confirmation(?: number)?|code)|confirmation (?:number|code)|hotel room (?:number|no\.?)?|room (?:number|no\.?))\s*(?:(?:is|was)\s+|[:=#]\s*)(?=[\p{L}\d@._-]*\d|[\p{L}\d@._-]{6})[\p{L}\d@._-]{2,}|(?:密码|口令|护照号码?|预订确认码|预订号|预订编号|房间号|酒店房号|银行卡号|信用卡号|手机号|帐户号码?|账户号码?)\s*(?:是|为|[:：=])?\s*[A-Za-z\d_-]{3,}/iu;
const explicitSecret=/\b(?:password|passcode|api[ -]?key|access token|auth token)\s*(?:[:=#]\s*|(?:is|was)\s+)\S+/iu;
const bareIdentifier=/\b(?:passport (?:number|no\.?|id)|booking (?:reference|confirmation(?: number)?|code)|reservation (?:reference|confirmation(?: number)?|code)|confirmation (?:number|code)|hotel room(?: (?:number|no\.?))?|room (?:number|no\.?))\s+(?=[A-Za-z\d_-]*\d)[A-Za-z\d_-]{3,}\b/iu;
const labeledNumber=/\b(?:mobile|phone|telephone|bank account|credit card|debit card)\s*(?:number|no\.?)?\s*(?:(?:is|was)\s+|[:=#]\s*)(?:[+()\d -]*\d){7,19}/iu;
// Only detect explicit identifier labels; do not block ordinary dates, budget
// amounts, route numbers, or legitimate public hotel/attraction names.
const identifierLabel=/\b(?:national id|identity card|driver(?:'s)? licen[cs]e|tax id|social security|passport|reservation|booking|credit card|debit card|bank account|iban)(?:\s+(?:number|no\.?|id|reference|code))?\s*(?:[:=#]|\bis\b)\s*(?=[\p{L}\d -]{0,23}\d)[\p{L}\d][\p{L}\d -]{2,25}/iu;
const bareLabeledPhone=/\b(?:my\s+)?(?:mobile|phone|telephone)(?:\s+number)?\s+(?:is\s+)?[+(]?\d[\d() .-]{5,30}\d/iu;
const chinesePrivate=/(?:身份证号?|护照号?|手机号|电话号码?|银行卡号?|信用卡号?|账号|账户号|验证码|门禁密码|预订编号|预约编号|房间号)\s*(?:是|为|[:=])?\s*(?=[A-Za-z\d+ .-]{0,23}\d)[A-Za-z\d+][A-Za-z\d+ .-]{2,23}/u;
const cardRun=/(?<!\d)(?:\d[ -]?){13,19}(?!\d)/gu;
function looksLikeCard(value:string){
 const digits=value.replace(/\D/g,'');
 let sum=0;
 for(let i=digits.length-1;i>=0;i--){let n=Number(digits[i]);if((digits.length-1-i)%2===1)n=n*2>9?n*2-9:n*2;sum+=n;}
 return digits.length>=13&&digits.length<=19&&sum>0&&sum%10===0;
}
export function containsPrivatePipDetail(value:unknown){
 if(typeof value!=='string')return false;
 // NFKC handles full-width digits/labels. Invisible formatting characters can
 // split an identifier without changing how a user sees it. Normalize solely
 // for the privacy check, never rewrite the actual travel question.
 const normalized=value.normalize('NFKC').replace(/\p{Cf}/gu,'');
 return email.test(normalized)||explicitSecret.test(normalized)||credential.test(normalized)||bareIdentifier.test(normalized)||labeledNumber.test(normalized)||identifierLabel.test(normalized)||bareLabeledPhone.test(normalized)||chinesePrivate.test(normalized)||Array.from(normalized.matchAll(cardRun)).some(match=>looksLikeCard(match[0]));
}
export function pipPrivateReply(chinese:boolean){
 return chinese?'为了保护你的隐私，请去掉预订、房间、账号或付款信息再发送。你可以在 My Trip 里保存私人信息。':'For your privacy, remove booking, room, account or payment details before sending. Keep private details in My Trip.';
}
// An explicit saved-plan change must remain in reviewable My Trip controls, never become an AI-created new plan.
export const isSavedPipTripWrite=(s:string)=>/^(?:(?:please|can you|could you|would you|help me)\s+)*(?:(?:delete|remove|cancel|edit|change|rename|update|move|reorder|add|modify|adjust|revise|reschedule).{0,60}|(?:make|suggest|propose)\s+(?:changes|edits|updates|adjustments).{0,25})\b(?:my|our|the|this)\s+(?:(?:saved|existing|current)\s+)?(?:plan|trip|itinerary)\b|^(?:(?:请|帮我|麻烦你)\s*)?(?:删(?:除|掉)?|修改|更改|取消|重排|编辑|更新|调整).{0,24}(?:已保存|现有|当前|我的|我们的|这趟).{0,12}(?:行程|旅行|计划)/iu.test(s);
export function pipSavedTripReply(chinese:boolean){
 return chinese?'我没有改动已保存的行程，也没有预订或付款。你可以到 My Trip 看清楚再修改。':"I haven’t changed your saved trip. I haven't made a booking, payment, or change on your behalf. Review or edit it in My Trip.";
}
