import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {summarizeCatalogueQuality} from './catalogue-quality-report.mts';
import {fromJsonLines,summarizeOperations} from './operations-report.mts';

const escapeHtml=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const percent=(x:number|null)=>x===null?'Not measured':(100*x).toFixed(1)+'%';
const milliseconds=(x:number|null)=>x===null?'Not measured':x+' ms';
type Input={cityLabel:string;asOf:string;catalogue:readonly unknown[];operations:readonly unknown[];coverage?:unknown};

// Optional per-feature audit evidence, not a production telemetry percentage.
function renderCoverage(value:unknown){
 if(!value||typeof value!=='object'||!('per_feature' in value)||!value.per_feature||typeof value.per_feature!=='object')return '';
 const rows=Object.entries(value.per_feature).flatMap(([feature,r])=>{
  if(!r||typeof r!=='object'||!Number.isSafeInteger(r.attempted)||r.attempted<0||!r.status_counts||typeof r.status_counts!=='object')return [];
  const counts=Object.entries(r.status_counts).filter(([,n])=>Number.isSafeInteger(n)&&Number(n)>=0).map(([status,n])=>escapeHtml(status.replaceAll('_',' '))+': '+n).join(', ');
  return ['<tr><th scope="row">'+escapeHtml(feature)+'</th><td>'+r.attempted+'</td><td>'+counts+'</td></tr>'];
 }).join('');
 return '<section aria-labelledby="sample"><h2 id="sample">Rotating global city sample</h2><p class="muted">Attempted city–feature pairs only. A scope check is not independent verification. Unchecked cases and true coverage gaps are counted separately. This is not worldwide coverage.</p><div class="table" role="region" aria-label="Global city sample table" tabindex="0"><table><thead><tr><th scope="col">Feature</th><th scope="col">Attempted</th><th scope="col">Outcomes</th></tr></thead><tbody>'+rows+'</tbody></table></div></section>';
}

export function renderDataQualityDashboard(input:Input){
 const catalogue=summarizeCatalogueQuality(input.catalogue,input.asOf);
 const operations=summarizeOperations(input.operations);
 const catalogueRows=Object.entries(catalogue.byKind).map(([kind,row])=>'<tr><th scope="row">'+escapeHtml(kind)+'</th><td>'+row.records+'</td><td>'+percent(row.completeness)+' <small>('+row.complete+'/'+row.records+')</small></td><td>'+percent(row.duplicateRatio)+' <small>('+row.duplicateRows+'/'+row.duplicateAssessable+')</small></td><td>'+row.invalidCoordinates+'</td><td>'+row.missingLocation+'</td><td>'+row.missingOrInvalidTimestamp+'</td><td>'+row.missingOrUnrecognizedSource+'</td><td>'+row.missingOrInvalidEndDate+'</td><td>'+row.expired+'</td></tr>').join('');
 const providerRows=Object.entries(catalogue.bySource).map(([source,count])=>'<li>'+escapeHtml(source)+': '+count+'</li>').join('');
 const serviceRows=operations.services.map(service=>{
  const ok=service.outcomes.ok??0;
  const observed=service.samples>1?percent(ok/service.samples):'Single observation';
  const outcomes=Object.entries(service.outcomes).map(([outcome,count])=>escapeHtml(outcome)+': '+count).join(', ');
  return '<tr><th scope="row">'+escapeHtml(service.service)+'</th><td>'+service.samples+'</td><td>'+observed+' <small>('+ok+'/'+service.samples+')</small></td><td>'+milliseconds(service.p50Ms)+'</td><td>'+milliseconds(service.p95Ms)+'</td><td>'+outcomes+'</td></tr>';
 }).join('');
 return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Catalogue quality | WanderWhiz internal</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f5ed;color:#173a33;font:1rem/1.5 system-ui,sans-serif}main{max-width:74rem;margin:auto;padding:clamp(1rem,4vw,3rem)}h1{line-height:1.12;margin:.45rem 0}h2{margin-top:0}section{border:1px solid #bac9bc;background:#fffefa;border-radius:1rem;padding:clamp(1rem,3vw,1.7rem);margin:1.2rem 0}.label{font-size:.84rem;letter-spacing:.05em;font-weight:700;text-transform:uppercase}.table{overflow-x:auto}.table:focus-visible{outline:3px solid #256757;outline-offset:3px}table{border-collapse:collapse;width:100%;min-width:44rem;text-align:left}td,th{padding:.65rem .5rem;border-bottom:1px solid #d2dad0;vertical-align:top}tbody th{font-weight:600;text-transform:capitalize}caption{text-align:left;margin-bottom:.45rem}small,.muted{color:#415c53}.sources{display:flex;gap:.5rem 1.5rem;flex-wrap:wrap;padding-left:1.2rem}.metric{font-size:1.08rem}
</style></head><body><main>
<header><p class="label">WanderWhiz • Internal • Offline snapshot</p><h1>Data quality</h1><p>${escapeHtml(input.cityLabel.slice(0,120))} · Catalogue as of ${catalogue.asOf} (city-local date)</p><p class="muted">Supplied samples only. Not a live or representative system-wide measure. Use verified measurements; keep fixtures out of operational reports.</p></header>
<section aria-labelledby="catalogue"><h2 id="catalogue">Public catalogue</h2>
<p class="metric">${catalogue.totals.records} accepted · ${catalogue.ignored} ignored · ${percent(catalogue.totals.completeness)} structurally complete</p>
${catalogue.totals.records?'<div class="table" role="region" aria-label="Catalogue metrics table" tabindex="0"><table><caption>Quality counts by catalogue record type</caption><thead><tr><th scope="col">Type</th><th scope="col">Rows</th><th scope="col">Complete</th><th scope="col">Duplicate candidates</th><th scope="col">Bad or missing coordinates</th><th scope="col">Missing place scope</th><th scope="col">Bad or missing observation time</th><th scope="col">Missing/unknown source</th><th scope="col">Bad event dates</th><th scope="col">Expired events</th></tr></thead><tbody>'+catalogueRows+'</tbody></table></div>':'<p>No catalogue measurements were supplied.</p>'}
<p class="muted">Duplicate candidates use only comparable records; same-day sessions may match. They are not automatically deleted. This view does not verify whether a venue is open or compare coverage between cities.</p>
${providerRows?'<h3>Recognized source counts</h3><ul class="sources">'+providerRows+'</ul>':''}</section>
<section aria-labelledby="operations"><h2 id="operations">Service observations</h2>
<p class="metric">${operations.accepted} accepted · ${operations.ignored} ignored</p>
${operations.accepted?'<div class="table" role="region" aria-label="Service metrics table" tabindex="0"><table><caption>Latency includes all accepted observations</caption><thead><tr><th scope="col">Service</th><th scope="col">Samples</th><th scope="col">Recorded OK in supplied samples</th><th scope="col">Median</th><th scope="col">95th percentile</th><th scope="col">Outcomes</th></tr></thead><tbody>'+serviceRows+'</tbody></table></div>':'<p>No service measurements were supplied.</p>'}
<p class="muted">Services without samples are not shown. Pip provider takeover is not measured by this snapshot.</p></section>
${renderCoverage(input.coverage)}
</main></body></html>`;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 try{
  const [cityLabel,asOf,cataloguePath,operationsPath,coveragePath]=process.argv.slice(2);
  if(!cityLabel||!asOf||!cataloguePath)throw Error('Usage: node scripts/data-quality-dashboard.mts "Public city" YYYY-MM-DD catalogue.jsonl [operations.jsonl] [coverage.json] > quality.html');
  const samples=async(path:string)=>fromJsonLines(await readFile(path,'utf8'));
  console.log(renderDataQualityDashboard({cityLabel,asOf,catalogue:await samples(cataloguePath),operations:operationsPath?await samples(operationsPath):[],coverage:coveragePath?JSON.parse(await readFile(coveragePath,'utf8')):undefined}));
 }catch(error){console.error(error instanceof Error?error.message:'Could not render quality snapshot.');process.exitCode=1;}
}
