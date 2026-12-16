# App iPhone Tandem TV

Application native (SwiftUI) bâtie sur le contenu de www.tandemtv.net,
avec Tandem Radio dans l'iPhone, sur l'écran verrouillé et dans CarPlay.

## D'où vient le contenu

L'app lit uniquement des fichiers publiés par le site, fabriqués par `build.mjs` :

| Fichier | Contenu |
|---|---|
| `/search.json` | toutes les vidéos |
| `/app/emissions.json` | les émissions et leurs vidéos |
| `/app/flash.json` | les 30 derniers Flash Info (titres, texte, son) |
| `/app/medias.json` | Tandem TV dans les médias |
| `/app/config.json` | **adresse du flux radio**, liens |

Changer l'adresse du flux radio : clé `app.radioFlux` de `site.config.json`.
Pas besoin de nouvelle version de l'app.

## Compiler sur le Mac mini (commandes à coller dans le Terminal)

Une seule fois : installer Xcode depuis l'App Store, l'ouvrir une fois, puis :

```bash
brew install xcodegen
```

Ensuite, à chaque fois :

```bash
cd ~/Desktop && rm -rf tandem-app && git clone --depth 1 -b claude/project-thread-f2hc8y https://github.com/Mikeloup/mikeloup.github.io.git tandem-app
cd ~/Desktop/tandem-app/app-iphone && xcodegen generate && open TandemTV.xcodeproj
```

Dans Xcode : choisir un iPhone en haut, puis ▶︎.
CarPlay dans le simulateur : menu I/O › External Displays › CarPlay.

## Ce qui dépend d'Apple

- Compte Apple Developer (99 $/an) pour installer sur un vrai iPhone durablement, TestFlight et App Store.
- Autorisation CarPlay audio : developer.apple.com/contact/carplay (après ouverture du compte).
  Tant qu'elle n'est pas accordée, pour installer sur un vrai iPhone, remplacer dans `project.yml`
  `TandemTV.entitlements` par `TandemTV-sans-CarPlay.entitlements`.
