import { describe, expect, it } from "vitest";
import {
  empreinte,
  liste,
  lireParametres,
  metadonnees,
} from "./formulaire.mjs";

describe("les paramètres au format du SDK", () => {
  it("lit la notation à crochets en objets imbriqués", () => {
    const p = lireParametres(
      "mode=payment&line_items[0][quantity]=1&line_items[0][price_data][currency]=eur" +
        "&metadata[retenue]=r%C3%A9f+42&success_url=http%3A%2F%2Flocalhost%2Fok%3Fid%3D%7BCHECKOUT_SESSION_ID%7D",
    );
    expect(p.mode).toBe("payment");
    expect(p.line_items["0"].quantity).toBe("1");
    expect(p.line_items["0"].price_data.currency).toBe("eur");
    expect(p.metadata.retenue).toBe("réf 42");
    expect(p.success_url).toBe("http://localhost/ok?id={CHECKOUT_SESSION_ID}");
  });

  it("lit les listes indexées et les listes `[]`", () => {
    expect(
      liste(lireParametres("types[0]=a&types[1]=b").types, "types"),
    ).toEqual(["a", "b"]);
    expect(liste(lireParametres("types[]=a&types[]=b").types, "types")).toEqual(
      ["a", "b"],
    );
    expect(liste(lireParametres("types=a").types, "types")).toEqual(["a"]);
    expect(liste(undefined, "types")).toEqual([]);
  });

  it.each([
    "__proto__[x]=1",
    "metadata[__proto__]=1",
    "a[constructor][prototype]=1",
    "a[b=1",
    "a=1&a[b]=2",
  ])("refuse un nom de paramètre dangereux ou mal formé : %s", (texte) => {
    expect(() => lireParametres(texte)).toThrow();
    expect({}.x).toBeUndefined();
  });

  it("compare les paramètres sans tenir compte de leur ordre", () => {
    expect(empreinte(lireParametres("a=1&b[c]=2&b[d]=3"))).toBe(
      empreinte(lireParametres("b[d]=3&a=1&b[c]=2")),
    );
    expect(empreinte(lireParametres("a=1"))).not.toBe(
      empreinte(lireParametres("a=2")),
    );
  });

  it("valide les métadonnées comme Stripe", () => {
    expect(
      metadonnees(lireParametres("metadata[a]=1&metadata[b]=").metadata),
    ).toEqual({ a: "1" });
    expect(() =>
      metadonnees(lireParametres("metadata[a][b]=1").metadata),
    ).toThrow(/Invalid string/);
    expect(() =>
      metadonnees(lireParametres(`metadata[${"k".repeat(41)}]=1`).metadata),
    ).toThrow(/too long/);
    expect(() => metadonnees("texte")).toThrow(/Invalid object/);
  });
});
