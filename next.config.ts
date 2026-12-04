import type { NextConfig } from "next";

// Un site statique (export), publié sur GitHub Pages sous le chemin du dépôt.
// La CI de la forge donne ce chemin dans BASE_PATH ; la preview et le poste le laissent vide.
const basePath = process.env.BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default nextConfig;
