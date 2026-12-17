# Guide de configuration Supabase — ENO CONNECT

Ce guide explique comment exécuter les scripts SQL sur votre projet Supabase existant (`https://cisuhiwcggvlqafkmdkh.supabase.co`) **sans supprimer ni écraser aucune donnée existante**.

---

## Étape 1 — Exécuter le schéma SQL, les triggers et le RLS

1. Ouvrez votre tableau de bord Supabase : **https://supabase.com/dashboard/project/cisuhiwcggvlqafkmdkh**
2. Dans le menu de gauche, cliquez sur **SQL Editor** → **New Query**.
3. Copiez intégralement le contenu du fichier `supabase/01_schema_and_rls.sql` et collez-le dans l'éditeur.
4. Cliquez sur **Run** (ou `Ctrl + Enter`).
   - Le script crée uniquement les tables manquantes (`IF NOT EXISTS`), les index, les fonctions helper (`is_admin`, `is_super_admin`, `is_correspondent_or_admin`, `admin_provision_staff_profile`, `resolve_login_email`), le trigger `handle_new_user()` et les politiques **Row Level Security (RLS)** pour les rôles `student`, `correspondent`, `mentor` et `admin`.
   - Les 6 catégories initiales dans `request_categories` sont insérées avec `ON CONFLICT DO NOTHING`.

---

## Étape 2 — Configurer le Storage privé et Realtime

1. Ouvrez une nouvelle requête dans **SQL Editor** → **New Query**.
2. Copiez intégralement le contenu du fichier `supabase/02_storage_and_realtime.sql`.
3. Cliquez sur **Run**.
   - Crée le bucket privé **`private-attachments`** (`public = false`, 10 Mo max, PDF/JPEG/PNG/WebP).
   - Active les politiques d'accès sur `storage.objects` (lecture par le propriétaire ou les correspondants/administrateurs).
   - Active **Supabase Realtime** sur `messages`, `notifications` et `support_requests`.

---

## Étape 3 — Désactiver la confirmation d'e-mail (Connexion directe sans quota SMTP)

Par défaut, Supabase limite l'envoi d'e-mails de confirmation (quota très faible sur le plan gratuit). Pour permettre aux étudiants et aux correspondants de se connecter **directement** juste après l'inscription (sans e-mail de confirmation) :

1. Dans Supabase Dashboard, allez dans **Authentication** → **Sign In / Providers** → **Email**.
2. **Décochez** (désactivez) l'option **Confirm email** puis cliquez sur **Save**.
3. Si des comptes avaient déjà été créés avant cette modification et restaient bloqués en attente de confirmation, exécutez dans **SQL Editor** :
   ```sql
   UPDATE auth.users
   SET email_confirmed_at = COALESCE(email_confirmed_at, now())
   WHERE email_confirmed_at IS NULL;
   ```
4. Dans **Authentication** → **URL Configuration**, réglez :
   - **Site URL** : `https://eno-connect-km.web.app`
   - **Redirect URLs** : ajoutez `https://eno-connect-km.web.app/**` et `http://localhost:8080/**`.

---

## Étape 4 — Activer votre compte Super Administrateur (`souleymanediagne740@gmail.com`)

1. Allez sur **`https://eno-connect-km.web.app/connexion.html`**.
2. Créez votre compte avec l'adresse **`souleymanediagne740@gmail.com`** (et confirmez le lien reçu par e-mail si *Confirm email* est activé dans Supabase Auth).
3. Le trigger SQL `handle_new_user()` détecte automatiquement `souleymanediagne740@gmail.com` et attribue :
   - `role = 'admin'`
   - `is_super_admin = true`
4. Si votre compte existait déjà dans `auth.users` avant l'exécution du script, exécutez simplement cette requête dans **SQL Editor** :
   ```sql
   UPDATE public.profiles
   SET role = 'admin', is_super_admin = true
   WHERE lower(email) = 'souleymanediagne740@gmail.com';
   ```

---

## Étape 5 — Création de comptes Correspondants / Parrains par le Super Admin

Dans votre espace (`espace.html` → onglet **Administration & Correspondants**), vous pouvez créer un compte Correspondant ou Parrain avec **Nom complet**, **Identifiant (`username`)**, **Email** et **Mot de passe** :

- **Mode standard (sans Edge Function) :** l'application crée le compte via un client Auth secondaire isolé (sans vous déconnecter) et attribue le rôle via la RPC `admin_provision_staff_profile`. Si *Confirm email* est activé dans Supabase Auth (`Authentication → Providers → Email`), le correspondant devra valider le lien reçu par mail (ou vous pouvez désactiver *Confirm email* si vous souhaitez que le mot de passe fonctionne immédiatement sans validation e-mail).
- **Mode avancé (optionnel — Edge Function `admin-create-user`) :** pour confirmer l'e-mail instantanément côté serveur, déployez la fonction fournie dans `supabase/functions/admin-create-user/index.ts` via la CLI Supabase (`supabase functions deploy admin-create-user`).
