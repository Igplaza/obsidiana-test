/* Obsidiana PWA · versión con recepción segura. No guarda respuestas de Supabase ni OAuth. */
const CACHE = "obsidiana-ios-beta-20261127-github-safe-v2";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "style.css?v=20261127-github-safe-v2",
  "mobile-ui.js?v=20261108-clear-controls-v310",
  "progression.js?v=20261108-balanced-v314",
  "app.js?v=20261127-github-safe-v2",
  "pdf-export.js?v=20261108-clear-controls-v310",
  "stats.js?v=20261108-clear-controls-v310",
  "share-safe-core.js?v=20261127-github-safe-v2",
  "sharing.js?v=20261127-github-safe-v2",
  "auth-bundle.js?v=20261106-linkfix1",
  "linking.js?v=20261108-clear-controls-v310",
  "connected.js?v=20261127-github-safe-v2",
  "beta-access.js?v=20261109-beta-privada",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];
self.addEventListener('install',event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate',event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('obsidiana-ios-beta-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch',event => {
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  if(['code','access_token','error','state','refresh_token'].some(k=>url.searchParams.has(k)))return;
  event.respondWith(fetch(req).then(response=>{
    if(response.ok && response.type==='basic'){
      const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(req,copy)).catch(()=>{});
    }
    return response;
  }).catch(async()=>{
    const cache=await caches.open(CACHE);
    return (await cache.match(req)) || (req.mode==='navigate' ? await cache.match('./index.html') : Response.error());
  }));
});
