import {z} from 'zod';
import {validDate} from '../src/utils/pipItinerary.mjs';
import {coordinate} from '../src/utils/mapData.mjs';
import {replanningLimit} from '../src/utils/pipDayReplan.mjs';

const dayReplanSchema=z.strictObject({
 destination:z.string().trim().min(1).max(80),
 style:z.enum(['relaxed','explore','food']),
 places:z.array(z.string().trim().min(1).max(64)).min(2).max(replanningLimit),
});
export type Destination = {lat: number; lng: number; label?: string};
type AgentInput = {question: string; location: Destination | null; history?: {role: 'user' | 'assistant'; content: string}[];tripDate?:string;dayReplan?:z.infer<typeof dayReplanSchema>};
// Input validation is a runtime boundary; TypeScript alone doesn't validate HTTP JSON.
const agentQuestion=z.object({
 question:z.string().min(1).max(500).refine(value=>value.trim().length>0),
 location:z.unknown().optional(),history:z.unknown().optional(),tripDate:z.string().refine(validDate).optional(),dayReplan:dayReplanSchema.optional(),
});
const agentLocation=z.object({lat:z.unknown(),lng:z.unknown(),label:z.unknown().optional()});
const agentHistoryTurn=z.object({role:z.enum(['user','assistant']),content:z.string()});

export function validateRequest(input: unknown): AgentInput {
 const raw=agentQuestion.safeParse(input);
 if(!raw.success)throw Object.assign(Error('Enter a question of 1–500 characters.'),{status:400});
 const body=raw.data;
 if(body.dayReplan)return {question:body.question.trim(),location:null,dayReplan:body.dayReplan};
 const location=body.location==null?null:agentLocation.safeParse(body.location);
 const point=location?.success?coordinate(location.data.lat,location.data.lng):null;
 if(location&&!point)throw Object.assign(Error('Choose a valid destination.'),{status:400});
 const label=location?.success&&typeof location.data.label==='string'?location.data.label.slice(0,100):'Selected location';
 // Older clients still send arbitrary turns; drop bad entries without advancing their privileges.
 const history=Array.isArray(body.history)?body.history.slice(-6).flatMap(turn=>{
  const parsed=agentHistoryTurn.safeParse(turn);
  return parsed.success?[{role:parsed.data.role,content:parsed.data.content.slice(0,500)}]:[];
 }):[];
 return {...(history.length?{history}:{}),question:body.question.trim(),...(body.tripDate?{tripDate:body.tripDate}:{}),location:point?{...point,label}:null};
}
