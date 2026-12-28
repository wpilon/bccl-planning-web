# Planning BCCL — site statique

Site statique (un seul fichier `index.html`, aucune dépendance JS externe) qui affiche le
planning des matchs du club depuis l'onglet **« Championnat »** du Google Sheet
*Planning Club - 2026/2027*, avec rafraîchissement en temps réel (toutes les 60 s,
sans rechargement de la page).

## Déploiement

Le conteneur nginx existe déjà : il suffit de copier les 3 fichiers du site dans le
volume associé à `/usr/share/nginx/html` (ou le sous-dossier configuré pour
planning.bccl69.fr).

```bash
cp index.html manifest.webmanifest sw.js /chemin/vers/volume/nginx/html/
```

- `index.html` : le site complet (CSS + JS inline).
- `manifest.webmanifest` : le manifest PWA (nom, icône, couleurs, mode standalone).
- `sw.js` : le service worker — `index.html` est en « réseau d'abord » (les mises à
  jour du site apparaissent dès le rechargement de la page, même pour les PWA
  installées), les autres assets de la coquille sont mis en cache pour un lancement
  hors ligne ; les données (Sheet, API FFBB, logos) passent toujours par le réseau et
  gèrent leur propre cache localStorage côté page. **À chaque déploiement modifié,
  incrémenter la constante `CACHE` dans `sw.js`** (ex. `bccl-planning-v2` → `v3`)
  pour purge proprement les anciens caches.

## ⚠️ Prérequis indispensable : partager le Google Sheet

Le site lit le Sheet en direct depuis le navigateur via l'export CSV public
(endpoint `gviz`). Le fichier doit donc être accessible sans authentification :

Dans Google Sheets : **Partager → Accès → « Tout le monde avec le lien » → Lecteur**.

## Tester en local

Ouvrir `index.html` en double-clic (`file://`) ne marche pas : l'origine du
navigateur est alors « null », que Google refuse (CORS). Servir le dossier en HTTP
résout le problème — Google renvoie l'en-tête CORS pour toute origine HTTP :

```bash
# dans le dossier bccl-planning-static
python -m http.server 8000
# puis ouvrir http://localhost:8000
```

Le site affiche d'ailleurs un message dédié quand il détecte `file://`.

## Si le navigateur est bloqué par CORS

Les endpoints `gviz` de Google ne garantissent pas les en-têtes CORS. Si le fetch
direct est refusé par le navigateur, la solution la plus simple reste un petit
proxy dans la config nginx existante de planning.bccl69.fr :

```nginx
location /data/planning.csv {
    proxy_pass https://docs.google.com/spreadsheets/d/1acXT205ZW15-mGp5g3zFHPGaFjqy8yFf27Lz13LLIuU/gviz/tq?tqx=out:csv&sheet=Championnat;
    proxy_ssl_server_name on;
    proxy_set_header Host docs.google.com;
    add_header Cache-Control "no-cache, no-store";
}
```

Et dans `index.html`, replace la constante `DATA_URL` par `"/data/planning.csv"`.

## Logos des clubs (fichiers locaux)

Les logos sont des **fichiers locaux** du dossier `crdb-logos` (récupération FFBB
comité Rhône 0069, cf. mémoire `reference_ffbb_logos`), copiés dans `logos/` du site
avec des noms de fichiers proprements normalisés (`ara0069XXX-nom-du-club.png`).

Le site embarque une table « nom normalisé → fichier » (`LOGO_MAP` dans `index.html`,
106 entrées) : recherche exacte, puis inclusion dans un sens ou l'autre, puis
repli « tous les mots du nom de fichier présents dans le nom d'adversaire » (cas des
interclubs « IE - CTC … »). Le logo du club (header, favicon et icône PWA) est
`logos/club.png`. Le service worker met les logos en cache au premier chargement
(cache-first), donc ils restent disponibles hors ligne.

Un adversaire sans logo dans le dossier (ex. Avenir Basket Dauphine, Chasse-sur-Rhône,
Crémieu, certains interclubs) affiche simplement son nom (pas d'erreur).

**Déploiement** : copier aussi le dossier `logos/` dans le volume nginx :

```bash
cp -r index.html manifest.webmanifest sw.js logos/ /chemin/vers/volume/nginx/html/
```

## Fonctionnalités du site

- **Logos** du club et de chaque adversaire (fichiers locaux du dossier `logos/`,
  table intégrée dans la page ; mis en cache par le service worker).
- Les filtres sont regroupés dans un **panneau repliable** (« Filtres ») : la barre
  de résumé affiche des **chips** pour les filtres actifs (Équipe · Dom. / Ext. ·
  Week-end · « + passés ») quand le panneau est fermé ; l'état ouvert/fermé est
  mémorisé dans le navigateur.
- Filtre par **équipe** (U18-1, U18-2, U15-1…) en **menu déroulant** avec compteurs
  (liste longue → plus ergonomique que des pastilles), trié par catégorie puis par
  numéro d'équipe, plus « Toutes les équipes ».
- Filtre **Domicile / Extérieur** en pastilles (peu d'options, plus rapide qu'un menu,
  avec compteurs, et « Toutes les rencontres ») ; le choix est mémorisé dans le
  navigateur.
- Filtre **week-end** en **menu déroulant** (avec compteurs : « Tous les week-ends »
  + chaque week-end « 9–10 janvier ») ;
  le **prochain week-end** (ou celui en cours) est pré-sélectionné au chargement, tant que
  l'utilisateur ne choisit pas explicitement autre chose (« Tous les week-ends » inclus) ;
  au choix d'un week-end, les matchs du samedi et du dimanche correspondants sont
  regroupés (« Week-end · 9–10 janvier ») avec un badge coloré par carte : « Sam. » en
  vert, « Dim. » en bleu.
- Le choix du filtre équipe et le **thème clair/sombre** (bouton dans l'en-tête) sont
  mémorisés dans le navigateur et restaurés au prochain chargement de la page.
- Regroupement par jour, badges Domicile (orange) / **Extérieur (violet)** ; la salle
  n'est affichée que pour les matchs **à l'extérieur** (les matchs à domicile se jouent
  au gymnase du club, l'information est redondante).
- La salle des matchs extérieurs est un **lien cliquable** vers une recherche Google
  Maps (`salle [, adresse], Rhône` — le suffixe « Rhône » évite les homonymies, la
  colonne « Adresse » du Sheet est actuellement vide mais est prise en compte dès
  qu'elle est remplie).
- **Affichage dédié à l'impression** : bouton « Imprimer » dans l'en-tête ; la feuille
  `@media print` masque les boutons et filtres, force la palette claire (le thème
  sombre est ignoré), conserve les couleurs des badges (`print-color-adjust:exact`),
  évite de couper les cartes entre deux pages et imprime la sélection affichée
  (filtres courants compris).
- Ligne « informations » distincte sous chaque match (fond discret, libellés en gras) :
  **responsable de salle** (colonne « Resp. Salle » du Sheet), **arbitres** et **table** (scores).
- **PWA** : manifest + service worker, favicon et icône avec le logo du club local
  (`logos/club.png`), installation possible sur mobile et coquille disponible hors ligne.
- **Arbitres** (colonnes Arbitre 1/2 du Sheet, séparés par « · ») et **table** (scores
  Table 1/2 affichés « Table : 45 – 52 » ; masqués si vides ou 0–0 avant le match).
- Matchs dont l'horaire est vide : « Horaire à confirmer » (sauf les exempts : « Exempt »).
- Les rencontres « Exempt » (pas d'adversaire) sont affichées avec le badge « Repos » et « Exempt » dans la colonne horaire, pour que le nombre de matchs affiché corresponde
  au nombre de lignes du Sheet.
- Case « Matchs passés » dans le panneau des filtres ; quand le panneau est replié,
  l'option active est signalée par une chip « + passés ».
- Rafraîchissement automatique toutes les 60 s + bouton « Actualiser ».
- Last-resort : une copie du CSV est gardée dans le navigateur ; en cas de panne du
  Sheet, le site reste fonctionnel avec la dernière copie et le signale.