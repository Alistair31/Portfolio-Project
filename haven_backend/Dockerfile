# Image de production du backend Haven (Next.js + Prisma).
# Construction : docker build -t haven-backend .
# Voir DEPLOIEMENT.md pour la procédure complète.

# --- Étape 1 : dépendances + build -----------------------------------------
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Le client Prisma est généré dans src/generated (ignoré par Git) : on le
# recrée avant le build Next.js qui l'importe.
RUN npx prisma generate && npm run build

# --- Étape 2 : image d'exécution ---------------------------------------------
FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production

# Utilisateur non-root : si l'application est compromise, l'attaquant n'a pas
# les droits root dans le conteneur.
RUN addgroup -S haven && adduser -S haven -G haven

COPY --from=build --chown=haven:haven /app ./
# Retire les dépendances de dev (vitest, eslint…) de l'image finale.
# prisma (CLI) reste nécessaire pour `prisma migrate deploy` au démarrage.
RUN npm prune --omit=dev && npm install --no-save prisma@6.19.3

USER haven
EXPOSE 3000

# Applique les migrations en attente puis démarre le serveur.
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
