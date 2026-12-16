// Account-wide spend policy. A provider subject to overage is denied until the
// vendor enforces a hard no-overage limit and that protection has been verified.
// Never substitute an in-memory/serverless counter for an account-wide cap.
const liveRequestCeilings = {travelAdvisor: 0} as const;
export function permitsMeteredProvider(provider: keyof typeof liveRequestCeilings): boolean {
 return liveRequestCeilings[provider] > 0;
}
