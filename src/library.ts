import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export type Metadata = {
  id: string;
  version: string;
  title: string;
  description: string;
  genres: string[];
  selected: boolean;
  author: string;
  source: string;
  license: string;
  permissions: { reviewed: true; evidence: string; reviewer: string };
};
export type Release = Metadata & {
  files: { game: { path: string; sha256: string; bytes: number }; license: { path: string; sha256: string; bytes: number } };
};
export type Catalog = { schema: 1; releases: Release[]; collections: { complete: string[]; select: string[] } };
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const HASH = /^[a-f0-9]{64}$/;
const text = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const https = (x: unknown) => { try { return typeof x === 'string' && new URL(x).protocol === 'https:' && !new URL(x).username && !new URL(x).password; } catch { return false; } };
export const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
export const key = (m: Pick<Metadata,'id'|'version'>) => m.id + '@' + m.version;
export function validateMetadata(value: unknown): asserts value is Metadata {
  if (!value || typeof value !== 'object') throw Error('Metadata must be an object');
  const m = value as Metadata;
  if (typeof m.id !== 'string' || !ID.test(m.id) || m.id.length > 64) throw Error('Invalid game ID');
  if (typeof m.version !== 'string' || !VERSION.test(m.version) || m.version.length > 64) throw Error('Invalid version');
  for (const name of ['title','description','author','license'] as const) {
    if (!text(m[name])) throw Error('Missing ' + name);
  }
  if (!Array.isArray(m.genres) || !m.genres.length || !m.genres.every(text)) throw Error('Genres required');
  if (typeof m.selected !== 'boolean' || !https(m.source)) throw Error('Invalid selection or source URL');
  if (m.permissions?.reviewed !== true || !text(m.permissions.reviewer) || !https(m.permissions.evidence)) throw Error('Permission review required');
}
function expectedPaths(m: Metadata) {
  const base = 'packages/' + m.id + '/' + m.version;
  return { game: base + '/game.html', license: base + '/LICENSE.txt' };
}
function newer(a: string, b: string) {
  const left = a.split('.').map(BigInt), right = b.split('.').map(BigInt);
  for (let i=0;i<3;i++) if(left[i]!==right[i]) return left[i]>right[i];
  return false;
}
export function makeCatalog(releases: Release[]): Catalog {
  const seen = new Set<string>();
  for (const r of releases) {
    validateMetadata(r);
    if (seen.has(key(r))) throw Error('Duplicate release: ' + key(r));
    seen.add(key(r));
    const expected = expectedPaths(r);
    for (const name of ['game','license'] as const) {
      const f = r.files?.[name];
      if (!f || f.path !== expected[name] || typeof f.sha256 !== 'string' || !HASH.test(f.sha256) || !Number.isSafeInteger(f.bytes) || f.bytes <= 0) throw Error('Invalid artifact record: ' + key(r));
    }
  }
  const ordered = [...releases].sort((a,b)=>key(a).localeCompare(key(b),'en'));
  const latest = new Map<string,Release>();
  for (const release of ordered) {
    const existing=latest.get(release.id);
    if(!existing || newer(release.version,existing.version)) latest.set(release.id,release);
  }
  const games=[...latest.values()];
  return {schema:1,releases:ordered,collections:{complete:games.map(key),select:games.filter(r=>r.selected).map(key)}};
}
async function ensureDirectory(root: string, relative: string) {
  const base=await fs.realpath(root);
  let current=base;
  for(const segment of relative.split('/')){
    if(!segment || segment==='.' || segment==='..')throw Error('Invalid directory segment');
    current=path.join(current,segment);
    await fs.mkdir(current).catch(error=>{if(error.code!=='EEXIST')throw error;});
    const stat=await fs.lstat(current);
    if(!stat.isDirectory() || stat.isSymbolicLink())throw Error('Unsafe directory: '+relative);
  }
  return current;
}
async function writeJson(file: string, value: unknown) {
  await fs.mkdir(path.dirname(file),{recursive:true});
  const tmp=file+'.'+process.pid+'.tmp';
  await fs.writeFile(tmp,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
  try { await fs.rename(tmp,file); } finally { await fs.rm(tmp,{force:true}); }
}
async function readRegular(root: string, relative: string): Promise<Buffer> {
  const base = await fs.realpath(root);
  const absolute = path.resolve(base,relative);
  if (!absolute.startsWith(base+path.sep)) throw Error('Path outside library');
  const actual = await fs.realpath(absolute);
  if (actual !== absolute) throw Error('Symlinks are not accepted: '+relative);
  const stat = await fs.stat(actual);
  if (!stat.isFile()) throw Error('Not a regular file: '+relative);
  return fs.readFile(actual);
}
export async function readCatalog(root: string): Promise<Catalog> {
  const data=JSON.parse((await readRegular(root,'catalog/catalog.json')).toString());
  if(data.schema!==1 || !Array.isArray(data.releases)) throw Error('Unsupported catalog schema');
  const expected=makeCatalog(data.releases);
  if(JSON.stringify(data)!==JSON.stringify(expected)) throw Error('Catalog differs from canonical release index');
  return expected;
}
export async function buildCatalog(root: string) {
  const releases: Release[] = [];
  const dir=await ensureDirectory(root,'catalog/releases');
  for (const item of (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
    if(!item.isFile() || !item.name.endsWith('.json')) throw Error('Unexpected release entry: '+item.name);
    const r=JSON.parse((await readRegular(root,'catalog/releases/'+item.name)).toString()) as Release;
    validateMetadata(r);
    if(item.name!==key(r)+'.json') throw Error('Invalid release filename');
    releases.push(r);
  }
  const catalog=makeCatalog(releases);
  await verifyArtifacts(root,catalog);
  await writeJson(path.join(root,'catalog','catalog.json'),catalog);
  return catalog;
}
export async function verifyArtifacts(root: string,catalog: Catalog) {
  for(const r of makeCatalog(catalog.releases).releases) {
    for(const f of [r.files.game,r.files.license]) {
      const bytes=await readRegular(root,f.path);
      if(bytes.length!==f.bytes || digest(bytes)!==f.sha256) throw Error('Integrity failure: '+f.path);
    }
  }
}
export async function verifyLibrary(root: string) {
  const catalog=await readCatalog(root);
  await verifyArtifacts(root,catalog);
  const dir=path.join(root,'catalog','releases');
  const names=(await fs.readdir(dir).catch(error=>{if(error.code==='ENOENT')return [];throw error;})).sort();
  const expected=catalog.releases.map(r=>key(r)+'.json').sort();
  if(JSON.stringify(names)!==JSON.stringify(expected)) throw Error('Release index mismatch; build the catalog');
  for(const r of catalog.releases) {
    const manifest=JSON.parse((await readRegular(root,'catalog/releases/'+key(r)+'.json')).toString());
    if(JSON.stringify(manifest)!==JSON.stringify(r)) throw Error('Manifest mismatch: '+key(r));
  }
  return catalog;
}
export async function registerRelease(root: string,input: Metadata,html: Uint8Array,license: Uint8Array) {
  validateMetadata(input);
  if(!/<html[\s>]/i.test(new TextDecoder().decode(html)) || !html.length || !license.length) throw Error('A single HTML document and license text are required');
  const m: Metadata={id:input.id,version:input.version,title:input.title,description:input.description,genres:[...input.genres],selected:input.selected,author:input.author,source:input.source,license:input.license,permissions:{reviewed:true,evidence:input.permissions.evidence,reviewer:input.permissions.reviewer}};
  const paths=expectedPaths(m);
  const release:Release={...m,files:{game:{path:paths.game,sha256:digest(html),bytes:html.length},license:{path:paths.license,sha256:digest(license),bytes:license.length}}};
  const packageDir=path.join(root,path.dirname(paths.game));
  const manifests=await ensureDirectory(root,'catalog/releases');
  await ensureDirectory(root,'packages/'+m.id);
  const manifest=path.join(manifests,key(m)+'.json');
  // Do not overwrite already published versions.
  await fs.mkdir(packageDir);
  let manifestCreated=false;
  try {
    await fs.writeFile(path.join(root,paths.game),html,{flag:'wx'});
    await fs.writeFile(path.join(root,paths.license),license,{flag:'wx'});
    await fs.writeFile(manifest,JSON.stringify(release,null,2)+'\n',{flag:'wx'});
    manifestCreated=true;
    await buildCatalog(root);
  } catch(error) {
    if(manifestCreated) await fs.rm(manifest,{force:true});
    await fs.rm(packageDir,{recursive:true,force:true});
    throw error;
  }
  return release;
}
