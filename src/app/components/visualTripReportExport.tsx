import {renderToStaticMarkup} from 'react-dom/server';
import {TripReportDailyCharts,VisitedPlacesOverview} from './TripReportVisuals';
import type {tripReportVisitMap,TripReportSpending} from '../../utils/tripInsights';

// This document is self-contained. CSP and normal React escaping are retained
// even if a traveler enters HTML-like content in a private note or stop title.
export function buildVisualTripReportExport(title:string,summaryText:string,mapped:ReturnType<typeof tripReportVisitMap>,spending:TripReportSpending){
 return '<!doctype html>'+renderToStaticMarkup(<html lang="en"><head>
  <meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta httpEquiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"/>
  <title>{title} | WanderWhiz trip summary</title>
  <style>{`*{box-sizing:border-box}body{margin:0;background:#f7f8f4;color:#213a36;font:16px/1.55 system-ui,sans-serif}
main{max-width:740px;margin:auto;padding:24px 16px}h1,h2,h5,p,figure{margin:0 0 .6rem;overflow-wrap:anywhere}
section{border:1px solid #dce8df;background:white;border-radius:12px;padding:16px;margin:12px 0}
.ww-report-chart{margin:.65rem 0;padding:.55rem .8rem}.ww-report-bar-list{list-style:none;margin:0;padding:0}
.ww-report-bar-list li{display:grid;grid-template-columns:1fr auto;gap:.12rem .6rem;margin:.4rem 0}
.ww-report-bar-list strong{font-weight:700}.ww-report-chart-track{grid-column:1/-1;display:block;background:#e1ebe3;height:.6rem;border-radius:99px;overflow:hidden}
.ww-report-chart-track span{display:block;background:#386c59;height:100%;border-radius:99px}
.ww-report-visit-plot{display:block;width:100%;max-width:480px;margin:.3rem auto;background:#eff6ef;border-radius:10px}
.ww-report-map-grid{stroke:#d3e1d9;fill:none}.ww-report-map-north{stroke:#315a52;fill:none;stroke-width:1.4}
.ww-report-map-north-label,.ww-report-map-label{font-size:10px;font-weight:750}.ww-report-map-north-label{fill:#315a52}
.ww-report-map-pin{fill:#275e55;stroke:white;stroke-width:2}.ww-report-map-label{fill:white}
.ww-small{font-size:.9rem}.ww-report-map-key{padding-left:1.3rem}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:0}
@media print{body{background:white}main{padding:0}.ww-report-bar-list li{break-inside:avoid}}`}</style>
 </head><body><main>
  <header><p>WanderWhiz · Private local report</p><h1>{title}</h1></header>
  <section aria-label="Spending charts"><h2>Daily spending</h2><TripReportDailyCharts spending={spending}/></section>
  <section aria-label="Visited places"><h2>Visited places overview</h2><VisitedPlacesOverview report={mapped}/></section>
  <section aria-label="Trip summary details"><h2>Trip details</h2><pre>{summaryText}</pre></section>
 </main></body></html>);
}
