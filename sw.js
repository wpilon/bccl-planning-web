/* Service worker — Planning BCCL (PWA)
   index.html : réseau d'abord (les mises à jour du site sont visibles immédiatement),
   avec repli sur le cache hors ligne.
   Autres assets de la coquille : cache-first.
   Données (Google Sheet, API FFBB, polices) : toujours réseau, jamais cachées ici
   — le site garde déjà son propre cache localStorage pour les matchs.
   ⚠️ À chaque déploiement de modifications, incrémenter CACHE (v2, v3…). */

var CACHE = "bccl-planning-v7";
var SHELL = ["./", "./index.html", "./manifest.webmanifest"];

self.addEventListener("install", function(e){
  e.waitUntil(
    caches.open(CACHE).then(function(c){ return c.addAll(SHELL); })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function(e){
  if(e.request.method !== "GET") return;
  var url = new URL(e.request.url);
  // requêtes externes (Sheet, API FFBB, fonts, logos) : on n'intercepte pas
  if(url.origin !== self.location.origin) return;

  var isShellPage = url.pathname === "/" || url.pathname === "/index.html" ||
                    url.pathname.endsWith("/index.html");

  if(isShellPage){
    // page principale : réseau d'abord, cache en repli (hors ligne)
    e.respondWith(
      fetch(e.request).then(function(resp){
        if(resp.ok){
          var clone = resp.clone();
          caches.open(CACHE).then(function(c){ c.put(e.request, clone); });
        }
        return resp;
      }).catch(function(){
        return caches.match(e.request) || caches.match("./index.html");
      })
    );
    return;
  }

  // autres assets de la coquille : cache d'abord, puis réseau (mise à jour silencieuse)
  e.respondWith(
    caches.match(e.request).then(function(cached){
      return cached || fetch(e.request).then(function(resp){
        if(resp.ok){
          var clone = resp.clone();
          caches.open(CACHE).then(function(c){ c.put(e.request, clone); });
        }
        return resp;
      }).catch(function(){
        return caches.match("./index.html");   // hors ligne : on sert la dernière copie
      });
    })
  );
});