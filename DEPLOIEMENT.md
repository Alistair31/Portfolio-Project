# Procédure de déploiement — Haven

Ce document décrit comment mettre en production le backend (`haven_backend`, Next.js + Prisma + PostgreSQL) et générer l'application mobile (`haven_app`, Flutter).

## 1. Architecture cible

| Élément | Rôle | Exemple d'hébergement |
| --- | --- | --- |
| PostgreSQL 16+ | Base de données | Prisma Postgres, Neon, ou conteneur `postgres` |
| Backend Next.js | API REST `/api/*` | Conteneur Docker (VPS, Render, Railway, Fly.io) |
| Reverse proxy | Terminaison HTTPS (certificat Let's Encrypt) | Caddy, Nginx, ou fourni par l'hébergeur |
| App Flutter | Client mobile | APK/AAB Android, IPA iOS |
| Firebase Cloud Messaging | Notifications push (optionnel) | Projet Firebase |

Le backend doit **toujours** être servi en HTTPS : les tokens JWT circulent dans l'en-tête `Authorization`.

## 2. Prérequis

- Node.js 24 et npm (build local) **ou** Docker
- Une base PostgreSQL accessible depuis le serveur
- Flutter SDK (stable) pour l'application mobile

## 3. Variables d'environnement

Copier `haven_backend/.env.example` en `.env` (local) ou déclarer les variables dans l'interface de l'hébergeur (production). Chaque secret doit être une chaîne aléatoire d'au moins 48 octets, différente par variable et par environnement :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

| Variable | Obligatoire | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | oui | Connexion PostgreSQL (`?sslmode=require` en production) |
| `JWT_SECRET` | oui | Signature des access tokens |
| `REPORT_INTEGRITY_SECRET` | oui | HMAC d'intégrité des signalements — **ne jamais le changer** après la mise en production, sinon tous les hash existants deviennent invalides |
| `ADMIN_SECRET` | oui | Accès aux routes `/api/admin/*` |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | non | Notifications push |
| `SEED_STAFF_PASSWORD` | dev uniquement | Mot de passe des comptes de démonstration |

## 4. Vérifications avant déploiement

Depuis `haven_backend/` :

```bash
npm ci
npx prisma generate
npx tsc --noEmit
npm test
```

Ces étapes sont rejouées automatiquement par la CI GitHub Actions (`.github/workflows/ci.yml`) à chaque push sur `main` et `dev`.

## 5. Déploiement du backend avec Docker (recommandé)

```bash
cd haven_backend
docker build -t haven-backend .
docker run -d --name haven-backend -p 3000:3000 --env-file .env --restart unless-stopped haven-backend
```

Au démarrage, le conteneur exécute `prisma migrate deploy` (applique uniquement les migrations pas encore jouées, sans jamais supprimer de données) puis `npm start`. Il tourne avec un utilisateur non-root.

Vérification :

```bash
curl -I https://api.mon-domaine.fr/api/schools
```

La réponse doit contenir `Strict-Transport-Security`, `X-Content-Type-Options: nosniff` et ne pas contenir `X-Powered-By`.

### En local : Docker Compose

Pour développer ou faire une démonstration, `docker-compose.yml` (à la racine du dépôt) lance l'API avec sa propre base PostgreSQL :

```bash
docker compose up -d --build     # base + API sur http://localhost:3000/api
docker compose run --rm seed     # une seule fois : établissements et comptes de démonstration
docker compose down              # arrêt ; ajouter -v pour effacer la base locale
```

Les secrets sont lus dans `haven_backend/.env`, mais `DATABASE_URL` y est remplacé par la base du conteneur `db` : ce lancement ne touche jamais la base distante. À l'inverse, la commande `docker run --env-file .env` ci-dessus utilise la base indiquée dans `.env` et y applique les migrations au démarrage.

## 6. Déploiement du backend sans Docker

```bash
cd haven_backend
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
npm start              # écoute sur le port 3000
```

En production, lancer `npm start` sous un gestionnaire de processus (pm2, systemd) pour le redémarrage automatique.

## 7. Base de données

- **Migrations** : toujours `npx prisma migrate deploy` en production, jamais `migrate dev` ni `migrate reset` (qui peuvent effacer des données). Ne jamais utiliser `prisma db push` sur une base partagée : il modifie la base sans créer de migration (voir rapport_bugs.md n°32).
- **Base distante existante** (mise à jour d'octobre 2026) : exécuter une seule fois `npx prisma migrate resolve --applied 20261001110000_sync_schema_drift` avant le premier `migrate deploy`.
- **Données initiales** : `npx prisma db seed` crée les établissements et les comptes staff de démonstration — à réserver au développement et à la recette.
- **Sauvegarde** quotidienne : `pg_dump "$DATABASE_URL" --format=custom --file=haven-$(date +%F).dump`, conservée hors du serveur. Restauration : `pg_restore --clean --dbname "$DATABASE_URL" haven-AAAA-MM-JJ.dump`.
- **Droits** : l'utilisateur PostgreSQL de l'application ne doit pas être superutilisateur.

## 8. Application mobile

L'URL de l'API est passée à la compilation (`String.fromEnvironment('BASE_URL')` dans `lib/services/api_service.dart`) :

```bash
cd haven_app
flutter pub get
flutter test
flutter build appbundle --release --dart-define=BASE_URL=https://api.mon-domaine.fr/api   # Google Play
flutter build apk --release --dart-define=BASE_URL=https://api.mon-domaine.fr/api         # installation directe
flutter build ipa --release --dart-define=BASE_URL=https://api.mon-domaine.fr/api         # iOS (macOS requis)
```

Une version Android publiée sur le Play Store doit être signée avec une clé de release (`android/key.properties`, jamais committée).

## 9. Après la mise en production

- Vérifier la connexion, la création d'un signalement et la réception d'une notification.
- Surveiller les logs du conteneur : `docker logs -f haven-backend`.
- Mettre à jour : `git pull`, puis reconstruire et relancer le conteneur (étape 5).
- Retour arrière : relancer l'image précédente (`docker run … haven-backend:<version-précédente>`). Une migration déjà appliquée n'est pas annulée automatiquement : prévoir un script SQL inverse si besoin.

## 10. Limites connues

- Le rate limiting est stocké en mémoire : il ne fonctionne correctement qu'avec **une seule instance** du backend. Pour plusieurs instances, le déplacer vers Redis.
