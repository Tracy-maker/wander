/** Shared bounded staging ingestion for reviewed public JSON catalogue exports. */
export type CatalogueRow=Record<string,unknown>;
export type CatalogueSource={
 endpoint:string;
 maxBytes:number;
 maxRows:number;
 extract:(payload:unknown)=>{rows:unknown[];total:number};
};
export function readCatalogueObject(x:unknown):CatalogueRow{
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Expected a catalogue object');
 return x as CatalogueRow;
}
export async function fetchOpenEventCatalogue(source:CatalogueSource,fetcher:typeof fetch=fetch){
 const endpoint=new URL(source.endpoint);
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.port)throw Error('Invalid reviewed endpoint');
 const res=await fetcher(endpoint,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(15_000)});
 if(!res.ok||!res.body||!res.headers.get('content-type')?.includes('application/json'))throw Error('Catalogue unavailable or non-JSON');
 if(Number(res.headers.get('content-length'))>source.maxBytes)throw Error('Catalogue exceeds byte limit');
 const reader=res.body.getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let bytes=0,raw='';
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   bytes+=value.byteLength;
   if(bytes>source.maxBytes)throw Error('Catalogue exceeds byte limit');
   raw+=decoder.decode(value,{stream:true});
  }
  raw+=decoder.decode();
 }catch(error){await reader.cancel().catch(()=>{});throw error;}
 finally{reader.releaseLock();}
 const {total,rows}=source.extract(JSON.parse(raw));
 if(!Number.isSafeInteger(total)||total<1||total>source.maxRows||total!==rows.length)throw Error('Catalogue incomplete or outside row bounds');
 return rows.map(readCatalogueObject);
}
