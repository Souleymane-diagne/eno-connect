# ENO CONNECT — Keur Massar

> « Un étudiant accompagné, une communauté renforcée. »

Plateforme numérique étudiante dédiée à l'ENO de Keur Massar (**HTML5 + Tailwind CSS + JavaScript pur**, sans Node.js requis à l'exécution), hébergée sur **Firebase Hosting** et propulsée par **Supabase** (Auth, PostgreSQL + RLS, Storage privé, Realtime) et **Cloudinary** (upload unsigned + compression navigateur WebP).

> **Indépendance :** ENO CONNECT est une initiative étudiante indépendante et ne se présente jamais comme un service officiel de l'UN-CHK.

---

## Les deux univers de la plateforme

### A. Découvrir l'ENO (`decouvrir-eno.html`)
- Localisation avec carte Leaflet + OpenStreetMap (`GPS_CONFIG_PLACEHOLDER`, géolocalisation uniquement au clic, départ manuel, lien Google Maps).
- Visite photographique guidée en **16 étapes** et galerie de **30 photos réelles** optimisées et floutées pour la confidentialité.
- Plan 2D schématique provisoire (« Plan provisoire non validé — Non à l'échelle »).
- Recherche de lieux, fiches détaillées et signalement d'informations à vérifier.

### B. Accompagner les étudiants (`connexion.html` & `espace.html`)
- **Supabase Auth** : inscription étudiante, connexion par email ou identifiant (`username`), réinitialisation de mot de passe, consentements enregistrés (`consent_records`).
- **Demandes d'aide (`support_requests`)** : catégories, priorité, suivi en direct, pièces jointes privées dans **Supabase Storage** (`private-attachments` via URL signées), évaluations (`evaluations`).
- **Parrainage (`mentors`, `mentorships`)** : annuaire des parrains vérifiés, demandes et suivi de parrainage.
- **Messagerie & notifications temps réel** : **Supabase Realtime** sur `messages` et `notifications`.
- **Compression automatique + Cloudinary (`ENO-connect`)** : redimensionnement & conversion WebP côté navigateur (`profile`, `content`, `tour`), comparaison avant/après + % économisé, barre de progression.
- **Pouvoir Super Admin (`souleymanediagne740@gmail.com`)** : création de comptes **Correspondants / Parrains** avec identifiant et mot de passe, gestion des comptes et consultation de `activity_logs`.

---

## Configuration Supabase (à exécuter une fois)

Suivez le guide détaillé dans **[SUPABASE_SETUP.md](SUPABASE_SETUP.md)** :
1. Exécuter `supabase/01_schema_and_rls.sql` dans **Supabase SQL Editor**.
2. Exécuter `supabase/02_storage_and_realtime.sql` dans **Supabase SQL Editor**.
3. Configurer les URL de redirection Auth (`https://eno-connect-km.web.app/**`).
4. Créer/connecter votre compte Super Admin `souleymanediagne740@gmail.com`.

---

## URLs & Tests locaux

- **Plateforme en ligne :** https://eno-connect-km.web.app
- **Test local sans Node.js :** `python -m http.server 8080` puis ouvrir `http://localhost:8080/index.html`.
