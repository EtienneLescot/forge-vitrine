import type { NextConfig } from "next";

// Une application rendue par un serveur, livrée en image de conteneur (ADR 0002 et 0003). La sortie
// autonome ne garde que ce que le serveur utilise ; l'image y ajoute les migrations et leur script.

const developpement = process.env.NODE_ENV === "development";

// Rien d'un autre site : ni script, ni style, ni police, ni image, ni cadre. Next.js écrit des scripts
// en ligne pour l'hydratation, d'où 'unsafe-inline' ; le serveur de développement a besoin d'eval et
// de son canal de rechargement.
const POLITIQUE_DE_CONTENU = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${developpement ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self'${developpement ? " ws:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const PRIVE = [
  { key: "Cache-Control", value: "no-store" },
  { key: "Referrer-Policy", value: "no-referrer" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  images: { unoptimized: true },
  // Drizzle reste un paquet de node_modules, tracé fichier par fichier : migrate.mjs s'en sert dans l'image.
  serverExternalPackages: ["drizzle-orm"],
  // Le migrateur de Drizzle ne sert qu'à migrate.mjs, que le traçage de Next.js ne suit pas.
  outputFileTracingIncludes: {
    "/api/sante": [
      "./node_modules/drizzle-orm/migrator.js",
      "./node_modules/drizzle-orm/node-postgres/migrator.js",
    ],
  },
  async headers() {
    return [
      {
        source: "/:chemin*",
        headers: [
          { key: "Content-Security-Policy", value: POLITIQUE_DE_CONTENU },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      { source: "/reserver", headers: PRIVE },
      { source: "/reserver/:chemin*", headers: PRIVE },
      { source: "/annuler", headers: PRIVE },
      {
        source: "/api/:chemin*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
