type ReservedQuota = {
 limit: number;
 usedIncludingReservation: number;
 checkedAtMs: number;
 resetsAtMs: number;
 hardNoOverageLimit: boolean;
};
type MeteredPolicy = {stopAtPercent: number; reserve: () => ReservedQuota | null};

const policies = {
 // No nonbillable account-wide quota source or hard cap has been verified for
 // this provider. A legacy key alone must never turn live calls back on.
 travelAdvisor: {stopAtPercent: 95, reserve: () => null},
} satisfies Record<string, MeteredPolicy>;

export function quotaAllowsReservation(quota: ReservedQuota | null, stopAtPercent: number, now = Date.now()): boolean {
 if (!quota?.hardNoOverageLimit || !Number.isFinite(now)) return false;
 const {limit, usedIncludingReservation, checkedAtMs, resetsAtMs} = quota;
 if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(usedIncludingReservation) || usedIncludingReservation < 1 ||
     !Number.isSafeInteger(stopAtPercent) || stopAtPercent < 1 || stopAtPercent > 100 ||
     !Number.isFinite(checkedAtMs) || !Number.isFinite(resetsAtMs) ||
     checkedAtMs > now || now - checkedAtMs > 60_000 || now >= resetsAtMs) return false;
 // Reject the request that would reach 95%, not just requests after it.
 return BigInt(usedIncludingReservation) * BigInt(100) < BigInt(limit) * BigInt(stopAtPercent);
}

export function permitsMeteredProvider(provider: keyof typeof policies): boolean {
 const policy: MeteredPolicy = policies[provider];
 // Any future reserve implementation must make an atomic reservation across
 // workers before granting access. Never use a process-local counter or the
 // charged API's post-request rate-limit header to authorize the next call.
 try {
  return quotaAllowsReservation(policy.reserve(), policy.stopAtPercent);
 } catch {
  return false;
 }
}
