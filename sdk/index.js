/**
 * Browser catalog SDK. Games are opened by the user through regular links.
 * No external proxies, automatic redirects, or remote code execution.
 */
export function readCollection(catalog, collection="select") {
  if (!["complete","select"].includes(collection)) throw new Error("Unknown MIA collection");
  if (catalog?.schema !== 1 || !Array.isArray(catalog.releases) || !Array.isArray(catalog.collections?.[collection])) throw new Error("Invalid MIA catalog");
  const keys=new Set(catalog.collections[collection]);
  return catalog.releases.filter(r=>keys.has(r.id+"@"+r.version));
}
export async function loadCollection(catalogUrl, collection="select", fetcher=globalThis.fetch) {
  const response=await fetcher(catalogUrl,{credentials:"omit"});
  if(!response.ok) throw new Error("MIA catalog unavailable ("+response.status+")");
  return readCollection(await response.json(),collection);
}
export function gameUrl(release, catalogUrl, base=globalThis.location?.href) {
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(release.id)||!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(release.version)) throw new Error("Invalid release");
  const expected="packages/"+release.id+"/"+release.version+"/game.html";
  if(release.files?.game?.path!==expected) throw new Error("Invalid game package path");
  const catalog=new URL(catalogUrl,base);
  if(!["https:","http:"].includes(catalog.protocol)||!catalog.pathname.endsWith("/catalog/catalog.json"))throw new Error("Invalid catalog location");
  return new URL("../"+expected,catalog).href;
}
export async function mountMia(target, {catalogUrl,collection="select"}={}) {
  const el=typeof target==="string"?document.querySelector(target):target;
  if(!el) throw new Error("MIA mount target not found");
  const games=await loadCollection(catalogUrl,collection);
  const list=document.createElement("ul");
  for(const game of games){
    const li=document.createElement("li");
    const link=document.createElement("a");
    link.textContent=game.title+" ("+game.version+")";
    link.href=gameUrl(game,catalogUrl);
    link.target="_blank";
    link.rel="noopener noreferrer";
    li.append(link);
    const credits=document.createElement("small");
    credits.textContent=" — "+game.author+" · "+game.license;
    li.append(credits);
    list.append(li);
  }
  if(!games.length){
    const message=document.createElement("p");
    message.textContent="No approved games in this collection yet.";
    el.replaceChildren(message);
  }else el.replaceChildren(list);
  return games;
}
