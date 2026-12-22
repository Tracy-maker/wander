import {readdir,readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';

const build=process.argv[2]??'build';
const js=join(build,'static','js'),css=join(build,'static','css');
const scripts=await readdir(js), styles=await readdir(css);
const list=(entry: RegExp)=>scripts.filter(name=>entry.test(name));
async function check(names: string[],dir: string,limit: number,label: string,compressed=true){
 if(!names.length)throw Error('Cannot verify '+label+': no build artifact.');
 const sizes=await Promise.all(names.map(async name=>compressed?gzipSync(await readFile(join(dir,name))).byteLength:(await stat(join(dir,name))).size));
 const total=sizes.reduce((sum,size)=>sum+size,0);
 console.log(label+': '+Math.round(total/1024)+' KiB'+(compressed?' gzip':'')+'; budget '+limit+' KiB');
 if(total>limit*1024)throw Error(label+' exceeds the release size budget.');
}
await check(list(/^main\.[0-9a-f]+\.js$/),js,280,'Main entry');
await check(styles.filter(name=>name.endsWith('.css')),css,60,'Styles');
const image=join(build,'static','webp');
await check((await readdir(image)).filter(name=>/^Home\./.test(name)),image,350,'Home illustration',false);
// Only World Clock loads the separate real WebGL globe runtime.
const globe=list(/^WorldGlobe\.[0-9a-f]+\.chunk\.js$/);
if(globe.length)await check(globe,js,225,'World Clock optional globe');
