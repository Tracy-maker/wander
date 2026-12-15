import {readFile} from 'node:fs/promises';
import {fetchOpenEventCatalogue,readCatalogueObject} from '../server/events/open-event-catalogue.mts';
import {estoniaCatalogue,stageEstoniaEvents} from '../server/events/estonia-open-spec.mts';

async function main(){
 const args=process.argv.slice(2);
 if(args.length&& (args.length!==2||args[0]!=='--local-fixture'))throw Error('Run without args for the reviewed source, or --local-fixture FILE for tests');
 const rows=args.length
  ?estoniaCatalogue.extract(JSON.parse(await readFile(args[1],'utf8'))).rows.map(readCatalogueObject)
  :await fetchOpenEventCatalogue(estoniaCatalogue);
 const result=stageEstoniaEvents(rows);
 // stdout only. A human reviews the new artifact; no overwrite or publication.
 process.stdout.write(JSON.stringify({...result,checkedOn:new Date().toISOString().slice(0,10)},null,2)+'\n');
}
main().catch(error=>{console.error(error instanceof Error?error.message:String(error));process.exitCode=1;});
