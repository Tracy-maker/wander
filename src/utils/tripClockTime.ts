type TimeSlot={from:number;until:number};

// Parse only exact, local 24-hour times and same-day ranges. Do not guess the
// clock meaning of labels like “Morning” or of overnight ranges.
export function dayTimeSlot(value:string):TimeSlot|null {
 const match=/^(\d{1,2}):([0-5]\d)(?:\s*(?:-|–|—|to)\s*(\d{1,2}):([0-5]\d))?$/i.exec(value.trim());
 if(!match||Number(match[1])>23||(match[3]!==undefined&&Number(match[3])>23))return null;
 const from=Number(match[1])*60+Number(match[2]);
 const until=match[3]===undefined?from:Number(match[3])*60+Number(match[4]);
 return (match[3]!==undefined&&until<=from)?null:{from,until};
}
