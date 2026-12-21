import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildCatalog, registerRelease, validateMetadata, verifyLibrary, makeCatalog } from '../src/library.ts';
import { readCollection, loadCollection, gameUrl } from '../sdk/index.js';
const fixture=JSON.parse(await fs.readFile(new URL('./fixtures/metadata.json',import.meta.url),'utf8'));
const html=await fs.readFile(new URL('./fixtures/signal-tiles.html',import.meta.url));
const license=await fs.readFile(new URL('../LICENSE',import.meta.url));
async function isolated(t: any) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mia-test-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  return dir;
}
test('empty catalog is valid and has both collections',async t=>{
  const dir=await isolated(t);
  assert.deepEqual(await buildCatalog(dir),{schema:1,releases:[],collections:{complete:[],select:[]}});
  await verifyLibrary(dir);
});
test('register, index, verify and reject overwrite',async t=>{
  const dir=await isolated(t);
  const release=await registerRelease(dir,fixture,html,license);
  const index=await verifyLibrary(dir);
  assert.equal(index.releases.length,1);assert.deepEqual(index.collections.select,['signal-tiles@0.1.0']);
  assert.equal(release.files.game.sha256.length,64);
  await assert.rejects(registerRelease(dir,fixture,html,license));
  assert.equal((await verifyLibrary(dir)).releases.length,1);
});
test('complete includes unselected releases and select excludes them',async t=>{
  const dir=await isolated(t);
  await registerRelease(dir,{...fixture,selected:false},html,license);
  const index=await verifyLibrary(dir);
  assert.equal(index.collections.complete.length,1);assert.equal(index.collections.select.length,0);
});
test('tampered game and license are detected',async t=>{
  const dir=await isolated(t);
  const release=await registerRelease(dir,fixture,html,license);
  await fs.appendFile(path.join(dir,release.files.game.path),'changed');
  await assert.rejects(verifyLibrary(dir),/Integrity failure/);
  await fs.writeFile(path.join(dir,release.files.game.path),html);
  await fs.appendFile(path.join(dir,release.files.license.path),'changed');
  await assert.rejects(verifyLibrary(dir),/Integrity failure/);
});
test('reject missing approval, unsafe IDs, unsafe source URL and invalid artifact path',async t=>{
  assert.throws(()=>validateMetadata({...fixture,id:'../escape'}),/Invalid game ID/);
  assert.throws(()=>validateMetadata({...fixture,permissions:{reviewed:false}}),/Permission review/);
  assert.throws(()=>validateMetadata({...fixture,source:'javascript:alert(1)'}),/Invalid selection/);
  const dir=await isolated(t);
  const entry=await registerRelease(dir,fixture,html,license);
  assert.throws(()=>makeCatalog([{...entry,files:{...entry.files,game:{...entry.files.game,path:'../escape.html'}}}]),/Invalid artifact/);
  assert.throws(()=>makeCatalog([entry,entry]),/Duplicate/);
});
test('catalog detects removed or changed release manifests',async t=>{
  const dir=await isolated(t);
  await registerRelease(dir,fixture,html,license);
  const file=path.join(dir,'catalog/releases/signal-tiles@0.1.0.json');
  await fs.rm(file);
  await assert.rejects(verifyLibrary(dir),/Release index mismatch/);
});
test('SDK reads collections, resolves paths and rejects invalid URLs',async t=>{
  const dir=await isolated(t);
  const release=await registerRelease(dir,fixture,html,license);
  const catalog=await verifyLibrary(dir);
  assert.deepEqual(readCollection(catalog,'select'),[release]);
  assert.deepEqual(await loadCollection('https://example.test/catalog/catalog.json','complete',async()=>({ok:true,json:async()=>catalog})),[release]);
  assert.equal(gameUrl(release,'https://example.test/mia/catalog/catalog.json'),'https://example.test/mia/packages/signal-tiles/0.1.0/game.html');
  assert.throws(()=>gameUrl({...release,id:'../bad'},'https://example.test/catalog/catalog.json'),/Invalid release/);
  assert.throws(()=>gameUrl(release,'javascript:alert(1)'),/Invalid catalog location/);
  await assert.rejects(loadCollection('https://example.test/catalog/catalog.json','select',async()=>({ok:false,status:404})),/unavailable/);
});
test('latest stable version appears once, older archives remain indexed',async t=>{
  const dir=await isolated(t);
  await registerRelease(dir,{...fixture,version:'1.9.0'},html,license);
  await registerRelease(dir,{...fixture,version:'1.10.0'},html,license);
  await registerRelease(dir,{...fixture,version:'1.2.0'},html,license);
  const index=await verifyLibrary(dir);
  assert.equal(index.releases.length,3);
  assert.deepEqual(index.collections.complete,['signal-tiles@1.10.0']);
  assert.equal(readCollection(index,'select')[0].version,'1.10.0');
});
test('refuse symlinked package directories',async t=>{
  const dir=await isolated(t),outside=await isolated(t);
  await fs.symlink(outside,path.join(dir,'packages'),'dir');
  await assert.rejects(registerRelease(dir,fixture,html,license),/Unsafe directory/);
  assert.deepEqual(await fs.readdir(outside),[]);
});
