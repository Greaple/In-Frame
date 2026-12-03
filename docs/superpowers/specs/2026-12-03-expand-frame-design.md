# Agrandir le cadre au-delà de la photo — design

## Pourquoi

Quand le format choisi (ex. 16:27) coupe une partie du sujet même à 100 %, on veut
pouvoir agrandir le cadre au-delà des bords de la photo et remplir le vide par un
fond — jamais de bandes blanches.

## Ce qui est décidé (par l'utilisateur)

- Pas de bouton « tout faire tenir » : c'est le curseur **Taille du cadre** qui
  dépasse 100 %.
- Le dépassement de 100 % doit être **clairement visible**.
- Réglage **par photo**, dans l'éditeur. Pas de réglage pour tout le lot.
- Deux fonds : **flou** (la même photo agrandie et floutée) ou **couleur unie**.

## Comportement

- **Curseur** : 20 % → 200 %, ou plus si nécessaire pour que la photo entière tienne
  dans le cadre (le maximum = max(200, taille « photo entière » arrondie au-dessus)).
  100 % = le plus grand cadre qui tient dans la photo (inchangé).
- **Au-delà de 100 %** (proposition) :
  - un repère fixe sur la piste du curseur à 100 % ;
  - la partie de la piste au-delà de 100 % et la valeur affichée passent en
    terre de Sienne ; une pastille « Agrandi » apparaît à côté de la valeur ;
  - sur la scène, le contour de la photo reste visible (fin trait pointillé) à
    l'intérieur du cadre, et la zone de fond est remplie comme à l'export ;
  - une section **Fond** apparaît dans l'inspecteur (masquée à ≤ 100 %).
- **Section Fond** : segmenté **Flou | Couleur**. Flou par défaut.
  Couleur : par défaut la couleur moyenne des bords de la photo ; nuancier
  (couleur des bords, blanc, noir) + sélecteur de couleur libre.
- **Déplacement et coins** : sur chaque axe, si le cadre est plus petit que la photo
  il reste dans la photo (comme aujourd'hui) ; s'il est plus grand, c'est la photo
  qui reste dans le cadre (on peut la faire glisser à l'intérieur, sans laisser de
  vide d'un seul côté au-delà du nécessaire). Les coins peuvent agrandir le cadre
  au-delà de la photo, jusqu'au maximum du curseur.
- **Scène** : la zone affichée est l'union photo ∪ cadre, pour que le cadre agrandi
  reste entièrement visible ; la photo rétrécit à l'écran quand on agrandit.
- **Planche contact** : la vignette montre le fond ; la pastille de format indique
  « Agrandi ».
- **Export** : résolution native conservée — un cadre agrandi donne un fichier plus
  grand en pixels. Le fond est opaque (aussi en PNG/WebP).
- **Réinitialiser**, rotation, miroir, changement de format : ramènent ou recalculent
  le cadre comme aujourd'hui ; changer de format garde l'échelle relative (y compris
  > 100 %).

## Approches pour le flou

1. **Filtre `blur()` du canevas** — le plus simple, mais absent de Safari : rejeté.
2. **Réduire puis agrandir** l'image — fonctionne partout, mais rendu en blocs.
3. **Retenue — petite image floutée commune** : on génère une fois par photo une
   petite version (≈ 64 px de côté) floutée en JS (flou en boîte, 3 passes), dans
   l'orientation de la photo. Elle sert à la fois d'aperçu (CSS) et de source pour
   l'export (agrandie avec lissage haute qualité). Aperçu et export sont donc
   identiques, partout, et c'est rapide.

## Modèle de données

- `CropBox` peut sortir de [0, 1] (x/y négatifs, largeur/hauteur > 1).
- `ReframeSettings.fill?: { mode: 'blur' | 'color'; color: string }` (absent = flou).
- `calculateCropCoordinates` ne borne plus le cadre à la photo ; `processImageItem`
  peint le fond (flou étiré pour couvrir le cadre, ou couleur) puis la photo.

## Laissé au builder

- Rayon exact du flou et léger assombrissement éventuel du fond flou.
- Limite de taille de canevas (iOS) : borner le maximum si la sortie dépasse la limite.
- Tests : géométrie (bornes par axe, cadre agrandi, export) en TDD.
