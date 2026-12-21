import { promises as fs } from 'node:fs';
import path from 'node:path';
import { buildCatalog,registerRelease,verifyLibrary } from './library.ts';
const root=process.cwd();
const [command,...args]=process.argv.slice(2);
try {
  if(command==='build' || command==='verify'){
    const result=command==='build'?await buildCatalog(root):await verifyLibrary(root);
    console.log('MIA: '+result.releases.length+' verified local releases; '+result.collections.select.length+' selected.');
  } else if(command==='register' && args.length===3){
    const release=await registerRelease(root,JSON.parse(await fs.readFile(args[0],'utf8')),await fs.readFile(args[1]),await fs.readFile(args[2]));
    console.log('Registered '+release.id+'@'+release.version);
  } else if(command==='demo' && args.length===0){
    const dir=path.join(root,'.demo');
    await fs.mkdir(dir,{recursive:true});
    const fixture=path.join(root,'tests','fixtures');
    const metadata=JSON.parse(await fs.readFile(path.join(fixture,'metadata.json'),'utf8'));
    try{await registerRelease(dir,metadata,await fs.readFile(path.join(fixture,'signal-tiles.html')),await fs.readFile(path.join(root,'LICENSE')));}
    catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
    await verifyLibrary(dir);
    console.log('Demo fixture verified in .demo/ (separate from public catalog)');
  } else {
    throw Error('Usage: build | verify | register <metadata.json> <game.html> <LICENSE.txt> | demo');
  }
} catch(error){
  console.error(error instanceof Error?error.message:error);
  process.exitCode=1;
}
