// Guarda o app no aparelho para abrir mesmo sem internet. Sempre tenta a versão nova primeiro.
// Também recebe o arquivo .gfsync pelo "Compartilhar" do Android.
const CACHE = "gf-consultorio-v17-16";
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

// Avisos para o Gabriel: o texto chega trancado e só este aparelho tem a chave (idb "avisos", gravada pela Central).
const chaveAvisos = () => new Promise(r => { const q = indexedDB.open("gf-antropometria", 1); q.onupgradeneeded = () => q.result.createObjectStore("kv"); q.onerror = () => r();
  q.onsuccess = () => { const g = q.result.transaction("kv").objectStore("kv").get("avisos"); g.onsuccess = () => r(g.result); g.onerror = () => r(); }; });
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
self.addEventListener("push", e => e.waitUntil((async () => {
  let d = {}, m = { t: "Aviso da Central", x: "Abra a Central para ver." };
  try { d = e.data.json(); m = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(d.iv) }, await chaveAvisos(), bytes(d.ct)))); } catch (err) {}
  await self.registration.showNotification(m.t, { body: m.x, icon: "icon-192.png", badge: "icon-192.png", tag: d.k || "gf", data: m.v });
})()));
self.addEventListener("notificationclick", e => { e.notification.close(); const v = e.notification.data;
  e.waitUntil(clients.matchAll({ type: "window" }).then(cs => { const c = cs.find(x => !x.url.includes("/paciente/"));
    if (c) { if (v) c.postMessage({ ver: v }); return c.focus(); } return clients.openWindow(v ? "./?ver=" + encodeURIComponent(v) : "./"); })); });
