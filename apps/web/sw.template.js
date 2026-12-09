/* Generated release-specific asset manifest is prepended by the build. */
const scope = new URL(self.registration.scope);
const prefix = "splitlume-shell:" + scope.pathname + ":";
const cacheName = prefix + RELEASE;
const assets = new Map(ASSETS.map(path => [new URL(path==="index.html"?"./":path,scope).href,path]));
self.addEventListener("install", event => {
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    try {
      await cache.addAll([...assets.keys()].map(url=>new Request(url,{cache:"reload",credentials:"same-origin",integrity:INTEGRITY[assets.get(url)],redirect:"error"})));
    } catch(error) {
      await caches.delete(cacheName);
      throw error;
    }
    // Do not force activation: old tabs must finish using the old asset set.
  })());
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==cacheName)await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.method!=="GET")return;
  const url=new URL(req.url);
  if(url.origin!==scope.origin)return;
  const navigation=req.mode==="navigate"&&(url.pathname===scope.pathname||url.pathname===new URL("index.html",scope).pathname);
  const key=navigation?scope.href:url.href;
  if(!assets.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const response=await cache.match(key);
    // Never cache runtime requests, financial records, or exported files.
    return response??new Response("Offline app assets are unavailable. Reconnect and reload.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
  })());
});
