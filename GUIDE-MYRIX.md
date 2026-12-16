# Myrix 0.6.0 • Windows x64

Cette édition personnelle regroupe les jeux et les commandes du PC. Elle ne modifie pas le shell de Windows. Le centre de contrôle est en français. Les anciennes pages conservent leur choix français / anglais.

## Mises à jour de la version installée

Lance Myrix depuis son raccourci habituel. La version installée depuis GitHub vérifie les publications au démarrage et quand tu la rouvres depuis la zone de notification. Une mise à jour téléchargée dans la première minute peut entraîner un redémarrage automatique. Si une partie, un enregistrement, un replay ou un export est détecté, termine cette activité puis rouvre Myrix. La vérification périodique a lieu toutes les 30 minutes. Une mise à jour prête peut aussi être appliquée en quittant complètement Myrix.

Les éditions d’essai Myrix 0.5 et portable restent isolées. Si tu utilises uniquement une de ces éditions, quitte-la puis installe une fois Myrix-Setup depuis la page Releases de mirko204/nyxa-launcher. Les paramètres de la version officielle et ceux de la version d’essai sont séparés. Les captures partagent les mêmes dossiers et leur suppression agit sur les fichiers réels.

Clique sur **Mon PC** en haut à gauche. Essaie les commandes hors jeu, puis avec un jeu en mode fenêtré sans bordures. Pour démarrer en plein écran à l’ouverture de session, coche **Mode console** et **Lancer avec Windows** dans Préférences.

## Raccourcis

| Touche | Action |
| --- | --- |
| Ctrl + Maj + Espace | Ouvrir ou fermer l’overlay sur l’écran du pointeur. |
| Ctrl + K | Rechercher un jeu depuis le launcher |
| F8 | Capturer l’écran principal |
| F9 | Démarrer ou arrêter la vidéo, y compris arrêter un replay actif |
| F10 | Sauvegarder les derniers segments du replay actif |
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

Utilise **Ctrl + Maj + Espace** ou **Mon PC › Son › Overlay**. Ferme avec Échap ou en cliquant dans le jeu. Le mode fenêtré sans bordures est conseillé, le plein écran exclusif peut masquer cette fenêtre. L’overlay prend le focus et évite de réafficher le launcher. Aucun code ne s’insère dans le jeu.

- Déplace chaque panneau par son titre et redimensionne-le par le coin inférieur droit. La barre du haut masque ou réaffiche les panneaux et la flèche circulaire rétablit la disposition initiale.
- Le mélangeur agit sur les volumes Windows. Clique sur l’icône du micro pour couper le périphérique sélectionné. Les commandes musicales pilotent la session multimédia Windows.
- Les températures et la charge GPU dépendent des pilotes. Pour les FPS, active PresentMon dans **Mon PC › Performances** avant la partie.
- Démarre le replay avant l’action puis garde les dernières secondes avec le bouton du panneau ou F10. Les captures d’écran depuis le panneau visent l’écran de l’overlay. La vidéo garde sa source du menu Clips.

## Son et profils

Le mélangeur affiche les périphériques actifs et les sessions des sorties actives. La modification de la sortie ou de l’entrée par défaut utilise une interface Windows qui peut être indisponible sur certaines versions. Une solution de repli ouvre Son Windows. Le changement de sortie ne redirige pas forcément un jeu déjà ouvert. Le retour micro nécessite un casque pour éviter le larsen. L’égaliseur à 10 bandes s’applique aux musiques locales de Myrix. Pour l’appliquer au PC, Equalizer APO doit déjà être configuré sur ta sortie. Active le mode système, clique sur **Afficher le fichier** et ajoute une fois Myrix-EQ.txt avec Include dans l’éditeur de configuration APO. Myrix actualise ce fichier et désactive son propre filtre musical pour éviter une double correction. Désactiver le mode système remet le fichier à plat.

Dans **Mon PC › Son › Mixage des clips**, laisse PC entier pour le mix habituel ou choisis le processus du jeu en cours sous Windows compatible (build 20348 ou plus récent). Clique sur Actualiser après avoir lancé le jeu. Dans ce second mode, Discord est exclu par défaut. Pour l’ajouter, rejoins un salon et active l’option. Une source absente à l’ouverture bloque la capture isolée. Avec plusieurs processus portant le même nom, vérifie le son par un court essai. Les volumes jeu, Discord et micro modifient seulement le mix enregistré. Les sources et la réduction du bruit micro s’appliquent au démarrage de la capture. L’export comporte une seule piste mixée.

Lorsqu’un jeu est détecté, le premier profil actif peut agir sur le volume principal, Discord, Spotify et Chrome si les sessions existent. Les niveaux vides sont ignorés. Myrix tente de rétablir les valeurs au départ du jeu si elles n’ont pas changé entre-temps. En cas d’arrêt brutal, il peut être nécessaire de rétablir le volume et l’alimentation manuellement. Évite les sessions simultanées pour les essais. Les plans disponibles dépendent du PC.

## Vidéos et replay

Dans Mon PC › Clips, choisis une fenêtre ou un écran, la hauteur maximale, la fréquence demandée et le débit. Vérifie la source après chaque redémarrage. Le son système peut inclure toutes les applications, même quand tu sélectionnes une fenêtre. Le microphone est désactivé au départ. Choisis une source sans contenu privé.

Active **Replay** avant la partie et attends plusieurs secondes. F10 écrit les derniers segments terminés. La durée est approximative et la toute dernière portion peut manquer. Une capture normale et le replay ne peuvent pas fonctionner ensemble. F9 arrête le mode actif. La fermeture de la fenêtre peut laisser Myrix en arrière-plan. Arrête la capture avant de quitter. Une coupure brutale peut laisser des segments dans %TEMP%\myrix-clip-*.

Ouvre une vidéo de la galerie puis **Découper / MP4**. Saisis les temps en secondes. Le recadrage 9:16 conserve le centre de l’image. Myrix produit une copie dans Vidéos\Myrix. L’enregistrement est en WebM, l’export MP4 utilise H.264 et AAC lorsque le son est présent. Les performances réellement atteintes dépendent du PC. Le filtre de jeu s’appuie sur les noms des fichiers.

## Mesures et périphériques

Active **Mesurer les FPS** avant le lancement du jeu. PresentMon mesure les présentations des images du processus détecté. Un lanceur intermédiaire, un pilote ou les permissions Windows peuvent empêcher la mesure. La moyenne utilise les intervalles valides de la chaîne de présentation suivie. Le 1 % low résume le centième d’intervalles le plus lent à partir de 100 mesures. Le bandeau facultatif affiche CPU, RAM et FPS disponibles. Les jeux en plein écran exclusif peuvent le masquer. Aucune injection dans le jeu.

Les bilans CPU et RAM sont échantillonnés toutes les dix secondes. Les températures, fréquences et données GPU dépendent des pilotes. Le test de stabilité contacte 1.1.1.1 sur le port TCP 443. Le test de débit descendant télécharge 10 Mo chez Cloudflare sur demande.

Pour la manette, appuie sur un bouton après la connexion. A valide, B revient, Start ouvre le panneau, LB et RB changent de page. Les axes et vibrations sont testables dans Myrix. La zone morte et la résolution simulée ne reprogramment pas la manette. Certaines actions, dont les sélecteurs de fichiers et la saisie de texte, peuvent nécessiter souris ou clavier.

## Limites de cette édition

Les écrans avancés, le Wi-Fi, le Bluetooth, les mises à jour de Windows, la gestion des programmes et certaines opérations sur les fichiers utilisent des fenêtres système. Les services web et certains jeux conservent leurs clients. La navigation interne liste jusqu’à 500 entrées par dossier. La bibliothèque de captures liste jusqu’à 600 fichiers. Myrix 0.5 de test ne se met pas automatiquement à jour.

Restent à développer ou à approfondir : export multipiste, gestion de quotas de stockage, pilotage des ventilateurs, remappage global et réglages matériels souris/manette, changement automatique de résolution par jeu, couverture intégrale à la manette, réglages DNS intégrés, historique thermique et suivi réseau par processus. Les réglages de fréquence et de HDR ouvrent Windows.

## Vérification

Des tests automatisés sous Linux couvrent les préférences, la navigation restreinte, les profils, les images, les intervalles vidéo, les statistiques et une chaîne FFmpeg avec un fichier synthétique. Le test vidéo utilise FFmpeg Linux. L’interface a été parcourue avec Chromium et des données simulées. Les scripts PowerShell ont été analysés et le code C# compilé. L’exécution de l’installateur et les intégrations Windows n’ont pas été testées sur un PC Windows.
