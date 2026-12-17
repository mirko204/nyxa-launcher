# Myrix 0.9.1 • Windows x64

Cette édition personnelle regroupe les jeux et les commandes du PC. Elle ne modifie pas le shell de Windows. Le centre de contrôle est en français. Les anciennes pages conservent leur choix français / anglais.

## Écrans

Passe la souris sur le bord gauche de Myrix et choisis Écrans. Sélectionne le moniteur puis un mode ou Personnalisée. Saisis la largeur, la hauteur et la fréquence, puis clique sur Tester. Sans confirmation sous 15 secondes, le module tente de restaurer les valeurs précédentes. Si l’image disparaît, attends sans toucher au clavier.

Les modes personnalisés et la mise à l’échelle dépendent du pilote AMD et du moniteur. Les couleurs AMD disponibles et le gamma/RVB Windows varient selon le mode et le HDR. Sur le bureau, les curseurs lancent un aperçu. Réinitialiser rappelle les réglages du premier essai de la session Myrix. Un jeu en plein écran exclusif peut imposer ses propres réglages.

Pour un profil, remplace Bureau par le nom du jeu. Teste et enregistre. Myrix restaure le bureau puis applique le profil au démarrage détecté du jeu et l’annule à la fin. Supprimer le profil conserve les modes créés dans le pilote.

## Synchronisation des heures Epic

Dans Bibliothèque → Jeux → Synchroniser Epic, sélectionne Ouvrir Epic. Connecte-toi sur www.epicgames.com dans ton navigateur. Colle uniquement la valeur temporaire authorizationCode dans Myrix. Ne partage jamais ce code. La session est chiffrée localement par Windows. Déconnecter sur ce PC supprime la session enregistrée et laisse les heures affichées.

Myrix récupère les totaux des jeux Epic installés par identifiant au démarrage, toutes les heures hors partie et une minute après chaque partie Epic. La lecture dépend d’un service Epic non garanti pour les logiciels tiers. Les corrections manuelles restent prioritaires. Pour utiliser le total Epic à leur place, sélectionne Profil et collection → Corriger → Revenir au suivi automatique.

Le module indépendant epic-time est distribué sous GPL-3.0-or-later avec le code et la licence de Legendary (Heroic Games Launcher, révision 170964e75affc0c04be467ec2b12879376738ef5) dans resources/native/epic-time. Sa compilation nécessite Python 3.12 ou 3.13 sous Windows, avec pip, curl et un accès à GitHub et PyPI. Aucun autre launcher n’est nécessaire à l’utilisation.

## Bibliothèque et raccourcis

Dans Bibliothèque → Applications, retrouve les applications du menu Démarrer. Actualiser relit la liste et les icônes Windows. Myrix ne compte pas ces applications comme des sessions de jeu.

Le temps Steam provient du compte actif ou du dernier compte identifié localement. Un clic droit sur un jeu → Profil et collection → Corriger permet de saisir le total actuel en heures et minutes, y compris pour Epic. Myrix ajoute les sessions suivantes. Revenir au suivi automatique rétablit le calcul sans effacer les sessions. Les heures saisies ne créent aucune session fictive dans les graphiques par jour.

Pour changer le raccourci de l’overlay, ouvre Barre latérale → Préférences et clique sur la combinaison affichée. Appuie sur les touches souhaitées ou sur Échap pour annuler.

## Mises à jour de la version installée

Lance Myrix depuis son raccourci habituel. La version installée depuis GitHub vérifie les publications au démarrage et quand tu la rouvres depuis la zone de notification. Une mise à jour téléchargée dans la première minute peut entraîner un redémarrage automatique. Si une partie, un enregistrement, un replay ou un export est détecté, termine cette activité puis rouvre Myrix. La vérification périodique a lieu toutes les 30 minutes. Une mise à jour prête peut aussi être appliquée en quittant complètement Myrix.

Les éditions d’essai Myrix 0.5 et portable restent isolées. Si tu utilises uniquement une de ces éditions, quitte-la puis installe une fois Myrix-Setup depuis la page Releases de mirko204/nyxa-launcher. Les paramètres de la version officielle et ceux de la version d’essai sont séparés. Les captures partagent les mêmes dossiers et leur suppression agit sur les fichiers réels.

Survole le bord gauche, à n’importe quelle hauteur. La barre latérale glisse à l’ouverture et se replie quand tu la quittes. Essaie les commandes hors jeu, puis avec un jeu en mode fenêtré sans bordures. Pour démarrer en plein écran à l’ouverture de session, coche **Mode console** et **Lancer avec Windows** dans Préférences.

## Raccourcis

| Touche | Action |
| --- | --- |
| Ctrl + Maj + Espace | Ouvrir ou fermer l’overlay sur l’écran du pointeur. |
| Ctrl + K | Rechercher un jeu depuis le launcher |
| F8 | Capturer l’écran principal |
| F9 | Démarrer ou arrêter la vidéo, y compris arrêter un replay actif |
| F10 | Garder les dernières secondes du jeu détecté, 30 s par défaut |
| F11 | Basculer le plein écran de Myrix |
| Échap | Fermer le panneau |

Les raccourcis globaux se changent dans Paramètres › Captures. Certaines applications peuvent les réserver.

## Jeux et visuels

Le fond du jeu remplit l’écran à l’accueil. Pour afficher la bannière entière avec un prolongement flou, ouvre les trois points du jeu, puis **Modifier les visuels** et **Image entière**. Le choix reste enregistré pour ce jeu. Les vignettes gardent leur cadrage.

- Dans la bibliothèque, fais un clic droit sur une vignette. Sur l’accueil, utilise aussi les trois points du jeu. **Modifier les visuels** donne accès aux candidats du catalogue, à l’import local et à la réinitialisation. Un fond vidéo doit être en MP4 ou WebM. Pour les logos, utilise de préférence des PNG transparents.
- Les vignettes horizontales et fonds sont recherchés séparément. Myrix inclut les fonds officiels de [Fortnite Infinite](https://store.epicgames.com/fr/p/fortnite) et de [Rocket League saison 25](https://store.epicgames.com/fr/p/rocket-league) pour cette version, y compris hors connexion. Un fond choisi manuellement reste prioritaire. Les autres jeux dépendent de la détection et des ressources disponibles. Des fonds abstraits restent possibles hors connexion ou si le catalogue ne retourne rien. Les images sont mises en cache localement. Un fournisseur peut changer ses URL.
- **Profil et collection** sert à régler l’alimentation et le son par jeu, nommer une collection, choisir une musique locale et placer le jeu en tête. Glisse les cartes sur l’accueil pour changer l’ordre manuel. Un autre tri le remplace.
- Pour les jeux Steam, Désinstaller ouvre la demande de désinstallation Steam. Ailleurs, Myrix ouvre la liste des applications Windows.

## Overlay en jeu

Utilise **Ctrl + Maj + Espace** ou **Barre latérale › Son › Overlay**. Ferme avec Échap ou en cliquant dans le jeu. Le mode fenêtré sans bordures est conseillé, le plein écran exclusif peut masquer cette fenêtre. L’overlay prend le focus et évite de réafficher le launcher. Aucun code ne s’insère dans le jeu.

- Déplace chaque panneau par son titre et redimensionne-le par le coin inférieur droit. La barre du haut masque ou réaffiche les panneaux et la flèche circulaire rétablit la disposition initiale.
- Le mélangeur agit sur les volumes Windows. Clique sur l’icône du micro pour couper le périphérique sélectionné. Les commandes musicales pilotent la session multimédia Windows.
- Les températures et la charge GPU dépendent des pilotes. Pour les FPS, active PresentMon dans **Barre latérale › Performances** avant la partie.
- Appuie sur F10 pour sauvegarder le clip. Les captures d’écran depuis le panneau visent l’écran de l’overlay. La vidéo garde sa source du menu Clips.

## Son et profils

Le mélangeur regroupe les sessions par application. Le bouton de droite coupe ou réactive le son. Clique sur le nom du casque ou du micro pour changer de périphérique. Les logos proviennent des exécutables accessibles à Windows. Les indicateurs de niveau suivent les périphériques par défaut. Certaines applications gardent la sortie précédente jusqu’au prochain lancement.

Pour tout le PC, ouvre **Barre latérale › Son › Obtenir Equalizer APO** si ce composant manque. Après installation, sélectionne ta sortie dans Equalizer APO et redémarre si demandé. Dans Myrix, clique sur **Relier au PC** et confirme. Myrix sauvegarde la configuration standard avant d’y ajouter son profil. Si le dossier est protégé ou l’installation personnalisée, affiche le fichier Myrix-EQ.txt et ajoute-le avec Include dans l’éditeur APO. Active **Appliquer au PC**. Compare le son en cochant puis décochant **Activer**. Le lien atteste que le fichier est référencé, le pilote doit aussi être actif sur le bon casque. Sans APO, l’égaliseur traite uniquement les musiques locales de Myrix.

Dans **Barre latérale › Son › Mixage des clips**, laisse PC entier pour le mix habituel ou choisis le processus du jeu en cours sous Windows compatible (build 20348 ou plus récent). Clique sur Actualiser après avoir lancé le jeu. Dans ce second mode, Discord est exclu par défaut. Pour l’ajouter, rejoins un salon et active l’option. Une source absente à l’ouverture bloque la capture isolée. Avec plusieurs processus portant le même nom, vérifie le son par un court essai. Les volumes jeu, Discord et micro modifient seulement le mix enregistré. Les sources et la réduction du bruit micro s’appliquent au démarrage de la capture. L’export comporte une seule piste mixée.

Lorsqu’un jeu est détecté, le premier profil actif peut agir sur le volume principal, Discord, Spotify et Chrome si les sessions existent. Les niveaux vides sont ignorés. Myrix tente de rétablir les valeurs au départ du jeu si elles n’ont pas changé entre-temps. En cas d’arrêt brutal, il peut être nécessaire de rétablir le volume et l’alimentation manuellement. Évite les sessions simultanées pour les essais. Les plans disponibles dépendent du PC.

## Vidéos et replay

Dans Barre latérale › Clips, choisis une fenêtre ou un écran, la hauteur maximale, la fréquence demandée et le débit. Vérifie la source après chaque redémarrage. Le son système peut inclure toutes les applications, même quand tu sélectionnes une fenêtre. Le microphone est désactivé au départ. Choisis une source sans contenu privé.

Par défaut, le tampon démarre quand Myrix détecte un jeu. **Barre latérale › Clips › Automatique en jeu** permet de le désactiver. La source par défaut est l’écran, y compris les autres fenêtres visibles si tu changes d’application pendant la partie. Le son suit tes réglages. Le micro est désactivé à la première installation. Après détection, laisse le tampon se remplir. F10 ou ton raccourci conserve jusqu’à la durée demandée, à une image clé près. Avant remplissage, le clip sera plus court. Les segments temporaires sur disque sont supprimés au fil de l’eau puis à l’arrêt. F9 arrête aussi le tampon actif. Il faut relancer la capture si tu l’as interrompue en cours de partie.

Ouvre une vidéo de la galerie puis **Découper / MP4**. Saisis les temps en secondes. Le recadrage 9:16 conserve le centre de l’image. Myrix produit une copie dans Vidéos\Myrix. L’enregistrement est en WebM, l’export MP4 utilise H.264 et AAC lorsque le son est présent. Les performances réellement atteintes dépendent du PC. Le filtre de jeu s’appuie sur les noms des fichiers.

## Mesures et périphériques

Active **Mesurer les FPS** avant le lancement du jeu. PresentMon mesure les présentations des images du processus détecté. Un lanceur intermédiaire, un pilote ou les permissions Windows peuvent empêcher la mesure. La moyenne utilise les intervalles valides de la chaîne de présentation suivie. Le 1 % low résume le centième d’intervalles le plus lent à partir de 100 mesures. Le bandeau facultatif affiche CPU, RAM et FPS disponibles. Les jeux en plein écran exclusif peuvent le masquer. Aucune injection dans le jeu.

Les bilans CPU et RAM sont échantillonnés toutes les dix secondes. Les températures, fréquences et données GPU dépendent des pilotes. Le test de stabilité contacte 1.1.1.1 sur le port TCP 443. Le test de débit descendant télécharge 10 Mo chez Cloudflare sur demande.

### Manette

Dans **Barre latérale › Périphériques**, choisis **Tous les jeux**, puis **8, 9, 10, 11 ou 12 bits** en haut de la page. Les deux sticks changent ensemble et conservent leurs courbes et zones mortes. Pour les régler séparément, utilise le menu sous chaque stick. **Native** garde la résolution de départ. Le profil du jeu détecté est prioritaire sur le profil global.

**Connexion automatique** est activée par défaut. Dès le premier réglage enregistré, Myrix retrouve la manette au démarrage ou quand tu l’allumes et tente de la reconnecter après une déconnexion. Il suffit de laisser Myrix ouvert ou réduit. Le mode automatique exige une seule entrée XInput et une seule sortie Xbox vérifiée. Le choix de résolution est sauvegardé sur ton PC et reste modifiable pendant le jeu.

**Première utilisation** — Branche uniquement ton récepteur USB et allume la manette en mode PC / XInput. Myrix utilise ViGEmBus pour la Xbox virtuelle et [HidHide](https://github.com/nefarius/HidHide/releases/latest) pour masquer la manette physique. Si Myrix propose **Obtenir HidHide**, installe le pilote et son outil de commande, redémarre Windows puis ferme le client de configuration HidHide. Myrix n’installe aucun pilote.

Si Myrix le demande, débranche puis rebranche le récepteur dans les 20 secondes. Attends **Une seule Xbox vérifiée** avant d’ouvrir le jeu. Un programme de contrôle séparé vérifie que la manette physique est masquée, puis que Windows expose une seule manette XInput. La même Xbox virtuelle transmet les changements de résolution, y compris ceux du profil actif. En mode exclusif, le graphique affiche la sortie relue. Les jeux déjà ouverts peuvent avoir conservé l’entrée physique. Vérifie aussi les autres logiciels de remappage et les exceptions HidHide si un jeu voit encore deux manettes.

Le masquage s’applique aux autres applications Windows sauf celles déjà autorisées dans HidHide. Désactive **Connexion automatique** ou quitte complètement Myrix pour libérer la manette. Myrix retire les réglages de masquage qu’il a ajoutés. Réduire Myrix dans la zone de notification garde la sortie active. Après une coupure, relance Myrix pour tenter la restauration. En cas de problème, ferme Myrix, ouvre **HidHide Configuration Client › Devices**, décoche ta manette si elle reste masquée puis rebranche-la. Les récepteurs partagés avec un clavier ou une souris et les connexions ambiguës ne sont pas pris en charge par ce mode.

En mode manuel, clique sur **Activer la sortie** ou **Déconnecter**. Tu peux désactiver **Manette virtuelle seule** avant la connexion pour garder les deux manettes visibles sans HidHide. Avec plusieurs manettes XInput, appuie sur **A** sur celle à utiliser. Laisse au moins une des quatre places XInput libre pour la Xbox virtuelle. En mode manuel, la sortie reste inactive au démarrage.

Si la connexion échoue, lis le message sous les sticks et le conseil près de **Réessayer**. Les vibrations peuvent fonctionner même si Windows ne fournit aucune entrée XInput. Si ViGEmBus est indisponible, le bouton **Obtenir ViGEmBus** ouvre la dernière version publiée du pilote. Le projet est archivé et le pilote ne reçoit plus de mises à jour.

**Sortie Windows** affiche uniquement les axes relus sur la Xbox virtuelle via XInput. Choisis **8 bits** et parcours chaque axe lentement. Les 256 cases se lisent de gauche à droite, du haut vers le bas, de 0 à 255. La case blanche indique la valeur actuelle, les violettes les autres valeurs observées. Les cases sombres restent à mesurer. Le centre vaut 128 et Y augmente vers le bas. De 9 à 12 bits, le compteur suit 512 à 4 096 niveaux. En mode natif, les valeurs XInput signées sont affichées directement.

**Effacer** remet les compteurs à zéro, tout comme un changement du profil actif ou de ses réglages. Le compteur peut manquer des niveaux lors de mouvements rapides. Il mesure la sortie virtuelle, sans certifier la précision du capteur ou le choix de manette du jeu.

### Spotify Premium

Dans **Barre latérale › Spotify**, ouvre Spotify Developers, crée ton application Web API et déclare exactement `http://127.0.0.1:8888/callback`. Colle uniquement le Client ID dans Myrix puis autorise la connexion dans ton navigateur. La session est chiffrée localement. Le bouton Déconnexion efface la copie locale.

Choisis un appareil Spotify Connect disponible. Si nécessaire lance Spotify une fois sur ton PC et choisis-le. Myrix pilote ce lecteur depuis le launcher ou l’overlay. Pour certaines playlists partagées, Spotify peut autoriser la lecture de la playlist sans donner accès à son détail. L’overlay garde les commandes multimédias Windows sans compte connecté.

## Limites de cette édition

Les écrans avancés, le Wi-Fi, le Bluetooth, les mises à jour de Windows, la gestion des programmes et certaines opérations sur les fichiers utilisent des fenêtres système. Les services web et certains jeux conservent leurs clients. La navigation interne liste jusqu’à 500 entrées par dossier. La bibliothèque de captures liste jusqu’à 600 fichiers. Myrix 0.5 de test ne se met pas automatiquement à jour.

Restent à développer ou à approfondir : export multipiste, gestion de quotas de stockage, pilotage des ventilateurs, remappage global et réglages matériels souris/manette, changement automatique de résolution par jeu, couverture intégrale à la manette, réglages DNS intégrés, historique thermique et suivi réseau par processus. Les réglages de fréquence et de HDR ouvrent Windows.

## Vérification

Des tests automatisés sous Linux couvrent les préférences, la navigation restreinte, les profils, les images, les intervalles vidéo, les statistiques et une chaîne FFmpeg avec un fichier synthétique. Le test vidéo utilise FFmpeg Linux. L’interface a été parcourue avec Chromium et des données simulées. Les scripts PowerShell ont été analysés et le code C# compilé. L’exécution de l’installateur et les intégrations Windows n’ont pas été testées sur un PC Windows.
