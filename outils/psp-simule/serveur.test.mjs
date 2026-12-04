import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SERVEUR = fileURLToPath(new URL("./serveur.mjs", import.meta.url));

function demarrer(env) {
  const processus = spawn(process.execPath, [SERVEUR], {
    env: { PATH: process.env.PATH, PSP_SIMULE_PORT: "0", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const pret = new Promise((resoudre, rejeter) => {
    let sortie = "";
    processus.stdout.on("data", (morceau) => {
      sortie += morceau;
      const port = /\(port (\d+)\)/.exec(sortie);
      if (port) resoudre({ port: Number(port[1]), sortie });
    });
    processus.on("exit", (code) =>
      rejeter(new Error(`Arrêt prématuré (code ${code}).`)),
    );
  });
  return { processus, pret };
}

function arreter(processus) {
  return new Promise((resoudre) => {
    processus.on("exit", (code) => resoudre(code));
    processus.kill("SIGTERM");
  });
}

describe("node outils/psp-simule/serveur.mjs", () => {
  it("démarre, répond sur /sante, puis s'arrête proprement", async () => {
    const { processus, pret } = demarrer({ PSP_SIMULE_CONTROLES: "1" });
    const { port, sortie } = await pret;
    expect(sortie).toContain("pilotage actif");
    const reponse = await fetch(`http://localhost:${port}/sante`);
    expect(await reponse.json()).toEqual({ statut: "ok" });
    expect(
      (await fetch(`http://localhost:${port}/_simulateur/requetes`)).status,
    ).toBe(200);
    expect((await fetch(`http://localhost:${port}/pay/%E0%A4%A`)).status).toBe(
      404,
    );
    expect(await arreter(processus)).toBe(0);
  });

  it("refuse de démarrer avec une adresse d'avis sans secret", async () => {
    const { pret } = demarrer({
      PSP_WEBHOOK_URL: "http://localhost:3000/avis",
    });
    await expect(pret).rejects.toThrow(/Arrêt prématuré/);
  });
});
