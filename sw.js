// Guarda o app no aparelho para abrir mesmo sem internet. Sempre tenta a versão nova primeiro.
// Também recebe o arquivo .gfsync pelo "Compartilhar" do Android.
const CACHE = "gf-consultorio-v17-13";
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "pdfjs/pdf.min.mjs", "pdfjs/pdf.worker.min.mjs"]))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== "gf-recebido").map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method === "POST" && u.origin === location.origin && u.pathname.endsWith("/receber")) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData(), f = fd.getAll("arquivo").find(x => x && typeof x !== "string");
        if (f) await (await caches.open("gf-recebido")).put("recebido", new Response(await f.text()));
      } catch (err) {}
      return Response.redirect("./?recebido=1", 303);
    })());
    return;
  }
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});
