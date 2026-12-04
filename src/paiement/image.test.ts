// Le prestataire simulé est un outil de test : il ne doit jamais entrer dans l'image de production.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RACINE = process.cwd();

function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    return statSync(chemin).isDirectory() ? fichiers(chemin) : [chemin];
  });
}

describe("l'image de production", () => {
  it("[exploitation/l-image-de-production-ne-contient-pas-le-simulateur] le contexte de construction exclut le simulateur, aucun module de l'application ne l'importe, et l'étape d'exécution ne copie que la sortie autonome", () => {
    const ignores = readFileSync(join(RACINE, ".dockerignore"), "utf8")
      .split("\n")
      .map((l) => l.trim());
    expect(ignores).toContain("outils");

    const code = fichiers(join(RACINE, "src")).filter(
      (f) => /\.(ts|tsx|mjs|js)$/.test(f) && !/\.test\.tsx?$/.test(f),
    );
    expect(code.length).toBeGreaterThan(20);
    const importeurs = code.filter((f) =>
      /outils\/|psp-simule/.test(readFileSync(f, "utf8")),
    );
    expect(importeurs.map((f) => relative(RACINE, f))).toEqual([]);

    const dockerfile = readFileSync(join(RACINE, "Dockerfile"), "utf8");
    const execution = dockerfile.slice(dockerfile.indexOf("AS execution"));
    const copies = execution
      .split("\n")
      .filter((l) => l.startsWith("COPY"))
      .map((l) => l.split(/\s+/).at(-2));
    expect(copies).toEqual([
      "/app/.next/standalone",
      "/app/.next/static",
      "/app/public",
      "/app/migrate.mjs",
      "/app/drizzle",
    ]);
  });

  it("[exploitation/l-image-de-production-ne-contient-pas-le-simulateur] la sortie autonome construite, quand elle existe, ne trace aucun fichier du simulateur", () => {
    const sortie = join(RACINE, ".next/standalone");
    const traces = existsSync(sortie)
      ? fichiers(sortie).filter((f) => !f.includes("node_modules"))
      : [];
    expect(
      traces.filter(
        (f) =>
          f.includes("psp-simule") ||
          (/\.(js|json|mjs)$/.test(f) &&
            readFileSync(f, "utf8").includes("psp-simule")),
      ),
    ).toEqual([]);
  });
});
