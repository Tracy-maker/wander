import React from 'react';
import ServiceNotice from './ServiceNotice';

export default class PageServiceBoundary extends React.Component<React.PropsWithChildren, {failed:boolean}> {
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){
  if(!this.state.failed)return this.props.children;
  return <main className="ww-page"><div className="ww-shell"><h1>This page couldn’t open</h1>
   <ServiceNotice kind="unavailable" title="This page is temporarily unavailable."
    message="Try opening it again, or return home. This message does not mean your saved trips were deleted."
    onRetry={()=>this.setState({failed:false})} link={{to:'/',label:'Return home'}}/>
  </div></main>;
 }
}
