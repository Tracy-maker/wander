// Local operator-reviewed availability-policy incident migration tool, never imported by API/build/automation.
// NO HTTP client, environment lookup, credential or automatic execution.
// It constructs one CAS EVAL command only; execution requires separate approval under the availability policy.
const LIMIT=2850, NORMAL_LIMIT=2700, RISK_CARRY=50, DAY_MS=86_400_000;
const ACCOUNT_PREFIX='{wanderwhiz:geoapify:wanderwhiz-quota}:';
const required=['approval','day','used','pending','last_ms','stopped','active_id'];
const int=s=>typeof s==='string'&&/^(0|[1-9][0-9]*)$/.test(s)&&Number.isSafeInteger(Number(s));
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const number=n=>Number.isSafeInteger(n)&&n>=0;
export const RECONCILE_LUA=`
local state, receipt, archive, evidence = KEYS[1], KEYS[2], KEYS[3], KEYS[4]
local expectedDay, currentDay, observedOldVendor, currentVendor, observedMs = tonumber(ARGV[1]),tonumber(ARGV[2]),tonumber(ARGV[3]),tonumber(ARGV[4]),tonumber(ARGV[5])
local proof,n = ARGV[6],tonumber(ARGV[7])
local function integer(v) return v and v >= 0 and v <= 9007199254740991 and v==math.floor(v) end
if not integer(expectedDay) or not integer(currentDay) or currentDay~=expectedDay+1 or
 not integer(observedOldVendor) or currentVendor~=0 or not integer(observedMs) or
 type(proof)~='string' or #proof~=64 or not string.match(proof,'^[0-9a-f]+$') or
 not integer(n) or n<7 or n>32 or #ARGV~=7+n*2 then return 0 end
local clock=redis.call('TIME')
local now=tonumber(clock[1])*1000+math.floor(tonumber(clock[2])/1000)
local today=math.floor(now/86400000)
if today~=currentDay or now%86400000<120000 or now%86400000>86280000 or
 observedMs>now or now-observedMs>120000 or math.floor(observedMs/86400000)~=today then return 0 end
if redis.call('TYPE',state).ok~='hash' or redis.call('PTTL',state)~=-1 or
 redis.call('HLEN',state)~=n or redis.call('EXISTS',receipt,archive,evidence)~=0 then return 0 end
local old={}
local flat={}
for i=1,n do
 local field=ARGV[6+i*2]
 local value=ARGV[7+i*2]
 if type(field)~='string' or #field<1 or #field>64 or old[field]~=nil or
    type(value)~='string' or #value>256 or redis.call('HGET',state,field)~=value then return 0 end
 old[field]=value
 flat[#flat+1]=field
 flat[#flat+1]=value
end
local day,used,pending,last,stopped=tonumber(old.day),tonumber(old.used),tonumber(old.pending),tonumber(old.last_ms),tonumber(old.stopped)
if old.approval~='exclusive-free-v1' or stopped~=2 or day~=expectedDay or
 not integer(used) or used+50>=2700 or not integer(pending) or pending<1 or pending>used or
 not integer(last) or math.floor(last/86400000)~=day or now-last<120000 or observedOldVendor>used or
 type(old.active_id)~='string' or
 state~='{wanderwhiz:geoapify:wanderwhiz-quota}:state:v1' or
 receipt~='{wanderwhiz:geoapify:wanderwhiz-quota}:r:'..old.active_id or
 archive~='{wanderwhiz:geoapify:wanderwhiz-quota}:reconcile:v1:'..expectedDay..':state' or
 evidence~='{wanderwhiz:geoapify:wanderwhiz-quota}:reconcile:v1:'..expectedDay..':evidence'
 then return 0 end
-- No reset or refund: carry every old booked credit (including pending) plus
-- the documented 50-credit conservative risk allowance. Vendor dashboard
-- observations are not an exact/final bill. This explicitly migrates policy.
-- Archive exact prior state, then write independent evidence, then reopen last.
-- Redis Lua serializes compare/archive/write; if an intermediate operation fails
-- before reopening, the original state remains paused. Never auto-retry.
redis.call('HSET',archive,unpack(flat))
redis.call('HSET',evidence,'old_day',expectedDay,'new_day',currentDay,'observed_old_vendor_all_keys_not_final',observedOldVendor,
 'current_vendor_all_keys',currentVendor,'observed_at_ms',observedMs,'evidence_sha256',proof,
 'carried_credits',used+50,'extra_estimated_risk',50,'migrated_at_ms',now,'policy','manual-availability-utc-carry-v1')
redis.call('HSET',state,'day',currentDay,'used',used+50,'pending',0,'active_id','','stopped',0,'last_ms',now,'active_risk',0,'cooldown_until_ms',0,'uncertain_streak',0,'last_uncertain_ms',0)
return 1
`;
function requireState(state){
 if(!state||typeof state!=='object'||Array.isArray(state))throw Error('exact private snapshot required');
 const pairs=Object.entries(state);
 if(pairs.length<7||pairs.length>32||!required.every(k=>Object.hasOwn(state,k))||
 pairs.some(([k,v])=>!/^[a-zA-Z0-9_]{1,64}$/.test(k)||typeof v!=='string'||v.length>256))
 throw Error('invalid state shape');
 if(state.approval!=='exclusive-free-v1'||state.stopped!=='2'||!uuid(state.active_id)||
 !['day','used','pending','last_ms'].every(k=>int(state[k]))||
 Number(state.used)+RISK_CARRY>=NORMAL_LIMIT||Number(state.used)>LIMIT||Number(state.pending)<1||
 Number(state.pending)>Number(state.used)||Math.floor(Number(state.last_ms)/DAY_MS)!==Number(state.day))
 throw Error('ineligible suspended state');
 return pairs.sort(([a],[b])=>a.localeCompare(b));
}
export function buildAvailabilityMigrationCommand({state,evidence,reviewedAtMs}={}){
 const pairs=requireState(state);
 const day=Number(state.day), used=Number(state.used);
 if(!evidence||evidence.exclusiveFreeNoOverage!==true||evidence.operatorAuthorizedAvailabilityMigration!==true||evidence.oldDayAllKeyObservedNotFinal!==true||
 evidence.currentDayAllKeyObservedZero!==true||evidence.noRequestInFlight!==true||evidence.noOtherAccountWriters!==true||
 evidence.oldDay!==day||evidence.currentDay!==day+1||!number(evidence.oldObservedCredits)||
 evidence.oldObservedCredits>used||evidence.currentCredits!==0||!number(evidence.observedAtMs)||
 !number(reviewedAtMs)||reviewedAtMs<evidence.observedAtMs||
 reviewedAtMs-evidence.observedAtMs>120000||Math.floor(reviewedAtMs/DAY_MS)!==day+1||
 Math.floor(evidence.observedAtMs/DAY_MS)!==day+1||reviewedAtMs%DAY_MS<120000||
 reviewedAtMs%DAY_MS>DAY_MS-120000||reviewedAtMs-Number(state.last_ms)<120000||
 typeof evidence.digest!=='string'||!/^[a-f0-9]{64}$/.test(evidence.digest))
 throw Error('explicit availability migration authorization and fresh all-key observations required');
 const keys=[ACCOUNT_PREFIX+'state:v1',ACCOUNT_PREFIX+'r:'+state.active_id,
 ACCOUNT_PREFIX+'reconcile:v1:'+day+':state',ACCOUNT_PREFIX+'reconcile:v1:'+day+':evidence'];
 return ['EVAL',RECONCILE_LUA,4,...keys,day,day+1,evidence.oldObservedCredits,0,evidence.observedAtMs,evidence.digest,pairs.length,...pairs.flat()];
}
