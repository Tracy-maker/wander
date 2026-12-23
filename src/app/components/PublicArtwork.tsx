import {useState,useEffect,type ImgHTMLAttributes,type SVGProps} from 'react';
import {runtimeArtworkUrl,isCloudOnlyArtwork} from '../../utils/visualAssets';

// Intentionally a neutral status panel, not a fabricated photograph.
const neutralArtwork='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect fill="#edf0e9" width="640" height="360"/><text x="320" y="180" text-anchor="middle" dominant-baseline="middle" fill="#4b645d" font-family="system-ui,sans-serif" font-size="16">Artwork temporarily unavailable</text></svg>');
type Source={src:string; assetPath?:string};
// This canonical path is independent from whichever origin is currently serving the artwork.
export function useArtworkSource({src,assetPath=src}:Source) {
 const cloud=runtimeArtworkUrl(assetPath);
 const [failed,setFailed]=useState<string|null>(null);
 const primary=cloud??src;
 const unavailable=isCloudOnlyArtwork(assetPath)&&failed===primary;
 return {source:unavailable?neutralArtwork:cloud&&failed!==cloud?cloud:src,assetPath,unavailable,onFailure:()=>setFailed(primary)};
}
export default function PublicArtwork({src,assetPath,...props}:Omit<ImgHTMLAttributes<HTMLImageElement>,'src'>&Source) {
 const art=useArtworkSource({src,assetPath});
 return <img {...props} style={art.unavailable&&props.alt===''?{...props.style,visibility:'hidden'}:props.style} referrerPolicy="no-referrer" src={art.source} alt={art.unavailable&&props.alt?"Artwork temporarily unavailable":props.alt} data-artwork-path={art.assetPath} data-artwork-unavailable={art.unavailable||undefined} onError={event=>{
  art.onFailure();props.onError?.(event);
 }}/>;
}
export function PublicArtworkSvg({src,assetPath,...props}:Omit<SVGProps<SVGImageElement>,'href'>&Source) {
 const art=useArtworkSource({src,assetPath});
 return <image {...props} href={art.source} data-artwork-path={art.assetPath} onError={event=>{
  art.onFailure();props.onError?.(event);
 }}/>;
}
// CSS image backgrounds lack a DOM error event. Verify the cloud resource, with an
// in-session local fallback; the browser coalesces the matching asset load.
export function useArtworkBackground(path:string){
 const art=useArtworkSource({src:path});
 useEffect(()=>{
  if(art.source===path)return;
  const image=new Image();image.onerror=art.onFailure;image.src=art.source;
  return()=>{image.onerror=null;};
 },[path,art.source]);
 return 'url("'+art.source+'")';
}
