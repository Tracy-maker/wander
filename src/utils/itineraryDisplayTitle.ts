/** Legacy travel-guide links can be truncated by old source parsing. Do not
 * turn a district/anchor into an asserted attraction or rewrite saved data. */
export function itineraryDisplayTitle(value:string):{title:string;needsReview:boolean}{
 if(!/\[\[|\]\]|#Q\d+/.test(value))return {title:value,needsReview:false};
 const complete=/^\[\[([^\]|]+)\|([^\]]+)\]\]$/.exec(value.trim());
 if(complete&&complete[2].trim()&&!/\[\[|\]\]|#Q\d+/.test(complete[2]))return {title:complete[2].trim(),needsReview:false};
 const readable=value.replace(/\[\[|\]\]/g,'').split('|')[0].split('#')[0].split('/').at(-1)?.trim();
 return {title:readable||'Unnamed stop',needsReview:true};
}
