# Calendar4Christmas - Calendrier de l'Avent du laboratoire

Projet déployé sur Cloudflare Workers + Cloudflare R2, avec **24 journées** composées chacune d'une **photo ou galerie de photos/vidéos** et d'une **surprise scientifique**. Le site fonctionne en français et en anglais.

## Accès et administration

- Cloudflare Access : protection du domaine Workers et de l'intégralité des routes `/api/*`.
- Écran d'invitation du calendrier : code d'accès habituel, côté navigateur.
- **Mode démo** : saisie du code de démonstration convenu dans le Worker, donnant immédiatement accès aux 24 jours, photos, vidéos et quiz, avant leur date réelle.
- **Administration** : un lien apparaît dans le calendrier lorsque le mode démo est actif. La même session démo permet d'ouvrir `/admin.html`, sans code ni jeton administrateur distinct.
- Le Worker émet un cookie de prévisualisation HMAC signé, `HttpOnly`, `Secure`, `SameSite=Strict`, valable 2 heures. Il peut facultativement utiliser un secret `DEMO_SIGNING_KEY` stocké dans Cloudflare pour améliorer la gestion de la signature, sans être un code de connexion utilisateur.

**Limite importante :** toute personne autorisée par Cloudflare Access et connaissant le code démo peut aussi modifier le calendrier. C'est le fonctionnement demandé pour un usage privé ; le code démo ne constitue pas un dispositif d'autorisation administrateur robuste. Cloudflare Access doit rester actif. Aucun secret ni média personnel ne doit être ajouté au dépôt public.

## L'administration

La page `/admin.html` permet :

- de choisir un jour parmi les 24 ;
- de répartir librement les photos, vidéos et albums ; de les déplacer, réordonner, retirer de chaque jour ou réutiliser sur plusieurs jours ;
- d'ajouter des médias à la bibliothèque R2 depuis le navigateur, un par un (JPEG, PNG, WebP, MP4 ; maximum 24 Mio par fichier) ;
- de renseigner titres, descriptions et légendes dans les deux langues ;
- de proposer chaque jour **une surprise scientifique automatique**, **une information personnalisée** ou **un quiz personnalisé** (2 à 4 réponses, choix correct, explication) ;
- d'enregistrer directement le calendrier dans R2, sans déploiement supplémentaire ;
- de vérifier la présence des fichiers dans R2.

Le bouton **Enregistrer** persiste l'organisation des 24 journées. L'import d'une nouvelle photo la met dans la médiathèque ; elle est ensuite attribuable à un jour.

### Migration de l'ancien calendrier

La version précédente contenait 21 journées photographiques et 3 journées scientifiques. Le Worker convertit automatiquement l'ancien fichier `calendar.json` au format **24 journées photographiques + bonus quotidien** et répartit trois médias des albums les plus fournis sur les trois derniers jours. Aucun média n'est supprimé ou déplacé physiquement dans R2. La première sauvegarde depuis l'administration enregistre durablement cette nouvelle organisation.

Les nouvelles photos sélectionnées dans l'administration sont stockées directement dans R2 (pas dans le dépôt GitHub).

## Galerie grand format, suppressions et remise à zéro

Dans l'administration, **Galerie plein écran** ouvre une médiathèque agrandie avec recherche et filtres (photos, vidéos, non affectés). Une photo peut être agrandie, inspectée, affectée à une journée ou supprimée définitivement après deux confirmations (alerte et saisie de son identifiant).

- **Retirer d'un jour** : délie simplement la photo de cette journée ; elle reste dans R2 et peut être réaffectée.
- **Supprimer définitivement** : retire le média de toutes les journées, de la médiathèque et supprime son objet R2. Cette opération ne peut pas être annulée.
- **Reset all · galerie comprise** : remet à zéro les 24 journées et leurs contenus, **vide la médiathèque et supprime définitivement toutes les photos/vidéos stockées sous `media/` dans R2**, y compris les fichiers éventuellement orphelins. Le fichier racine `calendar.json` est conservé sous une forme vide afin de permettre la reconstruction. Deux confirmations sont exigées, dont la saisie de `SUPPRIMER TOUT`. En cas de suppression incomplète, relancer Reset all permet de terminer le nettoyage. **Cette opération est irréversible.**

## Traduction automatique français vers anglais

La présentation reste bilingue. Quand le visiteur sélectionne **EN**, les titres, descriptions, légendes, informations et quiz s'affichent dans leur version anglaise.

L'administration dispose de l'option **Traduction anglaise automatique à l'enregistrement**, activée par défaut : toute modification d'un texte français est traduite lors de sa sauvegarde, sauf lorsque la version anglaise a été modifiée manuellement. Le bouton **Traduire FR → EN** permet également de relancer la traduction des champs du jour.

La traduction utilise **Cloudflare Workers AI** et le modèle `@cf/meta/m2m100-1.2b`, via la liaison `AI` dans `wrangler.jsonc`. Elle est susceptible de consommer le quota Workers AI du compte Cloudflare. Si cette ressource n'est pas activée ou que la traduction échoue, l'enregistrement automatique est interrompu afin d'éviter de publier involontairement des descriptions non traduites. Dans ce cas, désactiver la traduction automatique, renseigner la version anglaise manuellement, puis enregistrer.

## Édition « Noël au CSGA » : présentation et importation

Le calendrier est présenté comme une collection de **24 souvenirs du CSGA**, chacun avec un **album de photographies et vidéos** et une **surprise scientifique**. La présentation comporte une mise en page éditoriale différente pour téléphone et ordinateur : visionneuse grand format sur ordinateur, fenêtre plein écran, navigation tactile et bande de miniatures sur smartphone. L'encart public incitant à utiliser le mode démo est retiré.

**Une seule description existe par journée**, commune à toutes les photos de l'album. Elle est située au-dessus de la galerie, avec une mise en forme qui conserve les sauts de ligne et les paragraphes du fichier `infos.txt`. Les anciennes légendes individuelles ne sont plus présentées ni éditées dans l'interface publique.

Dans l'administration, **Importer le calendrier** ouvre un menu dédié en trois étapes :

1. Sélection du dossier parent `Calendar4Christmas_Import` contenant `Jour1` à `Jour24`.
2. Aperçu des 24 journées : titres, descriptions avec paragraphes, fichiers triés numériquement et miniatures des photos, avertissements éventuels.
3. Choix entre ajout et remplacement des affectations, puis confirmation avant l'envoi des fichiers dans R2.

Dans chaque dossier, les fichiers `1.jpg`, `2.jpg`, `10.jpg` sont chargés **dans cet ordre**, indépendamment de l'ordre dans lequel le navigateur les transmet. Des fichiers comme `photo_1.jpg`, `photo_2.jpg`, `photo_10.jpg` suivent également un ordre numérique naturel. Le contenu `Titre_FR` et `Description_FR` de `infos.txt` s'applique à **l'album entier**. Les traductions anglaises conservent le même découpage en lignes et paragraphes.

## Importer un dossier de photos déjà organisé par jour

L'administration propose **Importer un dossier de 24 jours**. Après décompression du modèle fourni dans la conversation, sélectionner le **dossier parent** `Calendar4Christmas_Import` (et non un sous-dossier JourN). Sur Chrome ou Edge, la sélection des répertoires utilise le mécanisme standard `webkitdirectory`.

Arborescence attendue :

```text
Calendar4Christmas_Import/
  LISEZ_MOI.txt
  Jour1/
    infos.txt
    photo_01.jpg
    photo_02.jpg
  Jour2/
    infos.txt
    groupe.webp
  ...
  Jour24/
    infos.txt
    video.mp4
```

Le contenu de chaque `infos.txt` est entièrement en **français** :

```ini
Titre_FR=Un Noël au laboratoire
Description_FR=Un moment convivial au laboratoire.
Cette description peut continuer sur plusieurs lignes.
```

Les champs `Titre_FR` et `Description_FR` sont lus automatiquement, et alimentent respectivement le titre et la description de la journée correspondante. Si la traduction automatique FR → EN est activée, les nouveaux textes seront traduits via Workers AI **lors de l'enregistrement**, puis publiés selon la langue sélectionnée par le visiteur.

Le récapitulatif d'import permet de choisir :
- **Remplacer les affectations** des jours importés, sans supprimer les anciens fichiers R2 (ils deviennent non affectés).
- **Ajouter** les nouvelles photos aux journées existantes.

Une journée présente uniquement dans le modèle, avec `infos.txt` vide et sans photo, **ne modifie pas les données du calendrier**. Une journée avec un titre ou une description rempli(e) peut être actualisée sans photo. En cas d'échec de transmission ou de traduction, le détail est indiqué et les médias déjà transférés restent disponibles dans la médiathèque.

La **galerie est classée par dossiers** (Jour1 à Jour24 et « Non affectés »), avec recherche et aperçu grand format. Un même fichier peut apparaître dans plusieurs dossiers si tu l'as affecté à plusieurs jours.

L'import par dossier nécessite un navigateur compatible (Chrome ou Edge recommandés). L'archive ZIP doit être **décompressée avant sélection**. Formats pris en charge : JPEG, PNG, WebP et MP4 (24 Mio par fichier, 50 médias au maximum par jour).

## Organisation Cloudflare

- `src/worker.js` : API des 24 journées, des photos, des bonus et de l'administration ;
- `public/index.html`, `public/app.js`, `public/secure-client.js` : calendrier et galerie ;
- `public/admin.html`, `public/admin.js`, `public/admin.css` : interface d'édition ;
- `public/surprises.js`, `public/surprises.en.js` : 47 surprises scientifiques possibles pour le bonus automatique ;
- `public/i18n.js` : sélection FR/EN ;
- `wrangler.jsonc` : déploiement Worker et liaison `MEDIA` au bucket privé `calendar4christmas-private`.

Les photos sont dans R2 aux clés `media/m001.jpg`, etc. Le fichier `calendar.json` est placé à la racine du bucket. Les routes `/api/media/*` contrôlent les dates de publication, sauf en mode démo.

## Consolidation du podium et des participants

Le classement regroupe les pseudonymes équivalents indépendamment des majuscules, accents, espaces et signes de ponctuation. Les réponses des différentes sessions sont réunies, avec une seule réponse par jour : la première chronologiquement est retenue, même si une tentative ultérieure était correcte.

Dans Administration → Participants et scores → Consulter, les variantes de pseudonyme différentes peuvent être rapprochées manuellement, après confirmation. Le rapprochement peut être annulé. Le classement du 25 décembre et l'export CSV utilisent les mêmes scores consolidés. Les profils et réponses originaux restent conservés dans le bucket R2 privé.

## Développement et contrôle

```bash
npm install
npm run check
npm test
npm run deploy
```

Le projet conserve le déploiement intermédiaire via GitHub jusqu'au transfert définitif du code dans Cloudflare Artifacts. **Ne pas supprimer GitHub avant d'avoir vérifié un déploiement indépendant du dépôt.**

## Licence

Projet personnel. Aucune licence de redistribution n'est accordée par défaut.
