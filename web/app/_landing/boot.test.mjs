import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { bootScript } from "./boot.ts";

test("retire le texte que l'hébergeur ajoute dans <head>, et rien d'autre", () => {
  const noeud = (nodeType) => ({ nodeType, remove() { head.childNodes = head.childNodes.filter((n) => n !== this); } });
  const meta = noeud(1);
  const commentaire = noeud(8);
  const head = { childNodes: [meta, noeud(3), commentaire] };
  vm.runInNewContext(bootScript, {
    document: { head, documentElement: { dataset: {} } },
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: () => null },
    location: { pathname: "/usage", hash: "" },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  });
  assert.deepEqual(head.childNodes, [meta, commentaire]);
});
