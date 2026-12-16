const splitClock=(value: string) => {
 const match=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value);
 return match ? Number(match[1])*60+Number(match[2]) : null;
};

export function nextTransitDeparture(date: string, asked: string, arrivalAt: string | undefined, stopTime?: string) {
 const arrival=arrivalAt?.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::([0-5]\d)(?:\.(\d{1,3}))?)?(?:Z|[+-]\d{2}:\d{2})$/);
 const earliest=splitClock(asked);
 if (!arrival || arrival[1]!==date || earliest===null) return null;
 const localMinutes=splitClock(arrival[2]);
 if(localMinutes===null || localMinutes<earliest) return null;
 // The route API accepts minutes only. Never round down to before arrival.
 const rounded=localMinutes+(Number(arrival[3]??0)>0 || Number(arrival[4]??0)>0?1:0);
 const range=stopTime?.trim().match(/^(\d{1,2}:\d{2})(?:\s*[-–—]\s*(\d{1,2}:\d{2}))?$/);
 const plannedStart=range?splitClock(range[1]):null;
 const plannedEnd=range?.[2]?splitClock(range[2]):null;
 if(plannedEnd!==null&&plannedStart!==null&&plannedEnd<plannedStart)return null;
 const next=Math.max(rounded,plannedEnd??plannedStart??0);
 return next<1440 ? String(Math.floor(next/60)).padStart(2,'0')+':'+String(next%60).padStart(2,'0') : null;
}
