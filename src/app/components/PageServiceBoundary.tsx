import React from 'react';
import ServiceNotice from './ServiceNotice';

type PageFailure='render'|'page-assets'|null;
export default class PageServiceBoundary extends React.Component<React.PropsWithChildren, {failure:PageFailure}> {
 state:{failure:PageFailure}={failure:null};
 static getDerivedStateFromError(error: unknown):{failure:PageFailure}{
  // Retrying React's render cannot replace a rejected, cached dynamic import.
  const message=error instanceof Error?error.message:'';
  const assets=/^Loading chunk .+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(message);
  return {failure:assets?'page-assets':'render'};
 }
 render(){
  const {failure}=this.state;
  if(!failure)return this.props.children;
  const reload=failure==='page-assets';
  return <main className="ww-page"><div className="ww-balance"><header className="ww-heading"><h1>This page couldn’t open</h1></header>
   <ServiceNotice kind="unavailable" title="This page is temporarily unavailable."
    message={reload?'Reload to try loading the current version. Saved trips stay on this device.':'Try opening it again, or return home. This message does not mean your saved trips were deleted.'}
    retryLabel={reload?'Reload page':'Try again'}
    onRetry={()=>{if(reload)window.location.reload();else this.setState({failure:null});}} link={{to:'/',label:'Return home'}}/>
  </div></main>;
 }
}
