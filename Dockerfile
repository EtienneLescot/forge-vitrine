# L'image de production de La Bicyclerie Mirabelle (ADR 0003). Construite par la CI, jamais sur un poste ;
# la même image tourne en preview, sur l'hébergeur simulé et en production.
# Toutes les étapes partent de la même image de base, épinglée par son empreinte.
ARG IMAGE_NODE=node:26.13.1-alpine3.24@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5

# 1. Les dépendances, exactement celles du verrou, sans script d'installation.
FROM ${IMAGE_NODE} AS dependances
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

# 2. La construction : la sortie autonome de Next.js, qui ne garde que les fichiers que le serveur utilise.
FROM ${IMAGE_NODE} AS construction
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=dependances /app/node_modules ./node_modules
COPY . .
# Les images ne sont pas optimisées par le serveur : sa bibliothèque d'images ne part pas en production.
RUN mkdir -p public \
  && npm run build \
  && rm -rf .next/standalone/node_modules/sharp .next/standalone/node_modules/@img

# 3. L'exécution : la sortie autonome, ses fichiers statiques, et les migrations avec leur script.
FROM ${IMAGE_NODE} AS execution
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# Ni npm, ni npx, ni gestionnaire de paquets : l'application n'en a pas besoin pour tourner.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg
# Les fichiers appartiennent à root et se lisent seulement : le processus ne peut pas les modifier.
COPY --from=construction /app/.next/standalone ./
COPY --from=construction /app/.next/static ./.next/static
COPY --from=construction /app/public ./public
# `docker run <image> node migrate.mjs` applique les migrations avant la mise en service.
COPY --from=construction /app/migrate.mjs ./migrate.mjs
COPY --from=construction /app/drizzle ./drizzle
# Un utilisateur sans privilège, prévu par l'image de base.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/sante').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
