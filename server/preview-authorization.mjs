// Server-only approval for one exact, ordinary Preview Git ref. Env values are
// configured by deploy operators, never taken from a request or hostname.
const legacySharedPreview='quality/unified-remediation';
const legacyDesignPreview='design/natural-travelers';
const exactGitRef=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(value)&&
 !/\s/.test(value)&&!value.includes('..')&&!value.startsWith('refs/')&&value.split('/').every(part=>part&&!part.startsWith('.')&&!part.endsWith('.')&&!part.endsWith('.lock'));

export function approvedPreviewRef(env,key,legacy=[]){
 const ref=env.VERCEL_GIT_COMMIT_REF;
 if(env.VERCEL_ENV!=='preview'||!exactGitRef(ref))return false;
 // A misconfigured explicit approval must fail closed, not fall back to legacy.
 const expected=env[key];
 return expected===undefined?legacy.includes(ref):exactGitRef(expected)&&expected===ref;
}

// Keep the separately authorised historical pilot, reconciliation and native
// transit scope unchanged; no ordinary ref setting inherits those permissions.
export const isLegacySharedPreview=env=>env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF===legacySharedPreview;
export const isPipPreviewApproved=env=>approvedPreviewRef(env,'PIP_APPROVED_PREVIEW_REF',[legacySharedPreview,legacyDesignPreview]);
export const isPipItineraryPreviewApproved=env=>isPipPreviewApproved(env)&&
 approvedPreviewRef(env,'PIP_APPROVED_PREVIEW_REF',[legacySharedPreview]);
export const isProtectedRouterPreviewApproved=env=>approvedPreviewRef(env,'ROUTE_ESTIMATE_APPROVED_PREVIEW_REF',[legacySharedPreview]);
