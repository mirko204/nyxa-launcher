# Myrix 0.9.2

## Utiliser un autre compte Epic pour Rocket League

Garde ton compte Fortnite connecté au lanceur Epic Games. Dans **Bibliothèque → Comptes Epic**, choisis **Connecter un autre compte**. Connecte ton propre compte Rocket League dans le navigateur sur epicgames.com. Saisis le code temporaire uniquement dans ta copie de Myrix. Ne le partage jamais. Vérifie le pseudo avant de confirmer.

Lance ensuite Rocket League depuis Myrix. Cette intégration non officielle via Legendary utilise le lanceur signé du jeu et conserve la session dédiée chiffrée sur ce PC. Si la session expire, reconnecte le compte. Pour effacer la session locale, sélectionne **Revenir au compte du lanceur Epic**. Les mises à jour du jeu restent gérées par Epic Games.

Lis [le guide de cette édition](GUIDE-MYRIX.md) avant de démarrer. Les sections historiques ci-dessous décrivent le projet antérieur.

## Reproduire la version

Le module manette utilise XInput et la bibliothèque cliente x64 ViGEmClient. La préparation Windows vérifie l’archive npm vigemclient 1.5.3 avant d’extraire la DLL, les en-têtes et la bibliothèque d’import. Le pilote ViGEmBus ne fait pas partie de cette distribution. Les tests de quantification natifs s’exécutent pendant la compilation Windows.

Le module Windows de capture audio par application se compile avec Visual Studio Build Tools, C++ x64 et un SDK Windows 11 récent. Il est inclus dans la version installable. Le développement sans Visual Studio reste possible en mode audio global.

Depuis Windows x64 avec Node.js 24 et npm, exécuter `npm ci`, `npm test` puis `npm start`. La préparation télécharge FFmpeg 9.1 Essentials depuis GyanD sur GitHub si nécessaire. Elle vérifie les empreintes SHA-256 de l’archive et du binaire. Windows utilise tar.exe et Linux utilise unzip. Les licences et références des dépendances natives figurent dans `native/`. Pour le test vidéo synthétique sous Linux il faut FFmpeg et FFprobe sur le PATH.

Pour l’édition de test séparée, exécuter `npx electron-builder --win dir --publish never` puis `node scripts/preview.js`. Le contenu de `dist/win-unpacked` est la version portable. Exécuter `makensis build/preview.nsi` avec NSIS 3 pour créer l’installateur de test. L’autre commande `npm run dist` garde le circuit normal du projet d’origine. Attention, le workflow GitHub historique publie une release lors d’un push sur main. Utiliser une branche de travail pour les essais.

## Documentation historique

# Myrix

Un launcher de jeux PC pour Windows : tous tes jeux au même endroit, ton temps de jeu et tes captures.

![Accueil](docs/accueil.jpg)

## Ce que fait Myrix

- **Accueil** : la grande image du jeu sélectionné (elle bouge doucement), son logo, ton temps de jeu, le bouton Jouer et la rangée de jaquettes en bas. Les flèches du clavier changent de jeu, Entrée le lance.
- **Bibliothèque** : tous tes jeux en grille, avec un filtre par plateforme, une recherche et un tri.
- **Captures** : tes clips et captures d'écran. F8 prend une capture d'écran, F9 démarre ou arrête un enregistrement, même en plein jeu. Les clips de la Xbox Game Bar et de NVIDIA apparaissent aussi.
- **Paramètres** (la roue dentée) :
  - **Activité** : temps de jeu du jour, de la semaine, du mois et au total, avec un graphique par jeu.
  - **Performance** : processeur et mémoire en direct.
  - **Captures** : raccourcis, bulle affichée par-dessus le jeu, dossiers surveillés.
  - **Apparence** : couleur d'accent, fond, flou, assombrissement, photo de profil.
  - **Système** : langue (français ou anglais), tri, lancement au démarrage de Windows.
- **Notifications** en haut à droite, et **Ctrl+K** pour chercher un jeu.

Jeux détectés tout seuls : Steam, Epic Games, Riot Games (VALORANT, League of Legends…), Ubisoft Connect, GOG, Battle.net, EA et Rockstar. Tu peux aussi ajouter n'importe quel jeu à la main.

![Bibliothèque](docs/bibliotheque.jpg)
![Activité](docs/activite.jpg)

## L'installer (le plus simple)

1. Va dans l'onglet **Releases** du dépôt sur GitHub et télécharge `Myrix-Setup-x.x.x.exe`.
2. Lance le fichier. Windows peut afficher « Windows a protégé votre ordinateur » parce que l'application n'est pas signée : clique sur **Informations complémentaires** puis **Exécuter quand même**.
3. L'installation se fait toute seule en quelques secondes. Myrix apparaît sur ton bureau et dans le menu Démarrer, puis se met à jour tout seul.

## Le lancer depuis le code

À faire une seule fois :

1. Installe **Node.js** (version LTS) depuis [nodejs.org](https://nodejs.org).
2. Installe **Git** depuis [git-scm.com](https://git-scm.com).

Ensuite, dans PowerShell :

```powershell
git clone https://github.com/mirko204/nyxa-launcher.git
cd nyxa-launcher
npm install
npm start
```

Pour fabriquer toi-même l'installateur `.exe` :

```powershell
npm run dist
```

Le fichier arrive dans le dossier `dist`.

GitHub le fabrique aussi tout seul : à chaque changement sur `main`, l'onglet **Actions** produit l'installateur. Quand `version` change dans `package.json`, GitHub publie aussi la nouvelle version dans **Releases**.

## Mises à jour automatiques

Myrix vérifie au démarrage puis toutes les 30 minutes s'il existe une nouvelle version dans les Releases du dépôt, la télécharge et l'installe quand tu le fermes (ou tout de suite depuis Paramètres > Système). Ça marche seulement si le dépôt est **public** et si Myrix a été installé avec `Myrix-Setup-x.x.x.exe`.

## Astuces

- **Images des jeux** : Myrix les trouve tout seul (Steam, catalogue Epic, jaquettes Twitch, logos Wikipédia). Pour des fonds et des logos encore plus beaux, crée une clé gratuite sur [SteamGridDB](https://www.steamgriddb.com/profile/preferences/api) et colle-la dans Paramètres > Système. Tu peux aussi choisir tes propres images avec le bouton « … » à côté de Jouer (jaquette, fond, logo). Le fond peut être une vidéo `.mp4` pour un accueil animé.
- **Temps de jeu** : Myrix regarde toutes les 15 secondes quel jeu tourne. Pour que ça compte, laisse Myrix ouvert (la croix le cache dans la zone de notification, à côté de l'horloge). Pour Steam, Myrix reprend aussi le temps de jeu déjà enregistré par Steam.
- **Changer le nom de l'application** : remplace `Myrix` dans `package.json` (`productName` et `build.productName`), dans `src/main/main.js` (`APP_NAME`) et dans `src/renderer/i18n.js`. Le logo est `assets/logo.svg`, l'icône est `assets/icon.png`.

## Où sont les fichiers

| Dossier | Contenu |
| --- | --- |
| `src/main` | La partie « Windows » : détection des jeux, lancement, temps de jeu, captures |
| `src/renderer` | L'interface : `index.html`, `styles.css`, `app.js`, les textes dans `i18n.js` |
| `assets` | Logo, icône et polices (Unbounded et Inter, licence OFL) |

Tes réglages et ton temps de jeu sont enregistrés dans `%APPDATA%\Myrix\myrix-data.json`.
