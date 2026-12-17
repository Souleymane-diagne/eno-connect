# ENO CONNECT — Rubrique « Découvrir l'ENO » (Keur Massar)

Plateforme web statique (**HTML5 + Tailwind CSS + JavaScript pur**, sans Node.js requis pour l'exécution) destinée à aider les nouveaux étudiants, les étudiants venant d'autres communes ou régions et les visiteurs autorisés à localiser l'ENO de Keur Massar, découvrir ses espaces en photos réelles et trouver un service ou un bureau.

> **Avertissement d'indépendance :** ENO CONNECT est une initiative étudiante indépendante et ne doit pas être présenté comme un service officiel de l'UN-CHK.

---

## Arborescence des fichiers créés

- `index.html` : page d'accueil ENO CONNECT présentant la rubrique « Découvrir l'ENO », une photo réelle de la façade, la promesse et les 3 actions (*Localiser l'ENO*, *Visiter l'ENO*, *Trouver un service*).
- `decouvrir-eno.html` : rubrique complète interactive regroupant :
  1. **Localisation et accès** (`#localisation`) : carte Leaflet + OpenStreetMap centrée sur la zone de Keur Massar tant que le GPS exact n'est pas validé, bouton *Itinéraire depuis ma position* (géolocalisation au clic uniquement, sans stockage), champ de départ manuel, lien Google Maps.
  2. **Visite photographique guidée** (`#visite`) : parcours en 16 étapes avec navigation clavier (`←` / `→`), vignettes paresseuses (`loading="lazy"`) et galerie des 30 photos optimisées.
  3. **Plan provisoire non validé** (`#plan`) : regroupement schématique par zones fonctionnelles (aucun étage, aucune distance ni position relative inventés).
  4. **Recherche de lieu & fiches détaillées** (`#recherche`) : recherche temps réel, filtres rapides, masquage par défaut des espaces « à confirmer » (activable par case à cocher), fiches détaillées en modale.
  5. **Signalement et checklist terrain** (`#verification`) : modale « Signaler une information incorrecte » (stockage local navigateur + résumé copiable) et liste des points à relever sur place.
- `404.html` : page d'erreur 404 personnalisée.
- `assets/css/styles.css` : styles complémentaires et accessibilité.
- `assets/js/config.js` : configuration centrale (`GPS_CONFIG_PLACEHOLDER`, `EXTERIOR_LANDMARKS_PLACEHOLDER`, date de vérification).
- `assets/js/app.js` : logique interactive (carte, visite guidée, plan provisoire, recherche, modales).
- `data/eno-keur-massar.json` : inventaire structuré des 23 lieux/espaces (`status: "confirmed"` ou `"needs_validation"`), 16 étapes de visite et index des 30 photos.
- `assets/media/photos/eno-01.jpg` .. `eno-30.jpg` : copies web optimisées (~53 Ko en moyenne) avec **floutage de confidentialité** sur les visages et plaques nominatives.
- `assets/media/thumbs/eno-01.jpg` .. `eno-30.jpg` : vignettes compressées (~11 Ko en moyenne) pour chargement mobile rapide.
- `assets/photos_originales/` : les 30 photos JPEG originales conservées intactes (exclues du déploiement public Firebase Hosting via `firebase.json`).
- `assets/video/` : la vidéo MP4 originale conservée intacte (clip de 2 s filmant le sol, non intégrée à l'interface publique).
- `docs/` : cahier des charges PDF, `inventaire_photos.csv` et planche contact `inventaire_visuel_30_photos.jpg`.
- `firebase.json` : configuration d'hébergement Firebase Hosting.

---

## Paramètres à renseigner après vérification sur place

Dans `assets/js/config.js` et `data/eno-keur-massar.json` :
1. **`GPS_CONFIG_PLACEHOLDER`** (`assets/js/config.js`) : renseigner `lat`, `lng` exacts devant l'entrée vitrée principale et passer `isConfirmed: true`.
2. **`EXTERIOR_LANDMARKS_PLACEHOLDER`** (`assets/js/config.js`) : ajouter les repères extérieurs vérifiés (arrêts de transport, axes routiers).
3. **Étages, horaires et lieux `needs_validation`** (`data/eno-keur-massar.json`) : confirmer notamment *Open Speace A & B*, l'espace polyvalent (photos 15/25), la salle photo 19, les accès techniques et les horaires officiels, puis passer `status` à `"confirmed"` et mettre à jour `lastVerifiedDate`.
4. **Autorisation établissement** : obtenir la validation écrite d'un responsable de l'ENO avant diffusion publique officielle.

---

## Tests locaux sans Node.js obligatoire

Pour tester en local avec Python (ou tout serveur statique) :
```bash
python -m http.server 8080
```
Puis ouvrir `http://localhost:8080/index.html` et `http://localhost:8080/decouvrir-eno.html`.
