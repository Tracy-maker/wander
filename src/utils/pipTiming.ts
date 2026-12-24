// A bounded sequential planning budget. Leave headroom for Redis admission,
// release, platform overhead and client-side city resolution. No parallel models.
export const PIP_PLAN_PRIMARY_MS=14_000;
export const PIP_PLAN_BACKUP_MS=18_000;
export const PIP_CHAT_PRIMARY_MS=6_500;
export const PIP_CHAT_BACKUP_MS=11_000;
export const PIP_SERVER_DEADLINE_MS=36_000;
export const PIP_BROWSER_DEADLINE_MS=48_000;
export const PIP_PLAN_MAX_TOKENS=3_000;
export const PIP_CHAT_MAX_TOKENS=650;
