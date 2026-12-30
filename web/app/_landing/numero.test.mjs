import assert from "node:assert/strict";
import { test } from "node:test";
import { numero } from "./numero.ts";

test("un numéro est compris comme on l'écrit", () => {
  for (const t of ["34567890", "3456-7890", "+509 34 56 78 90", "00509 3456 7890", "509 34567890"]) assert.equal(numero(t), "+509 3456 7890");
  assert.equal(numero("+33 (6) 12.34.56.78"), "+33612345678");
  assert.equal(numero("  "), "");
});

test("sans indicatif ou illisible, il est refusé", () => {
  for (const t of ["0612345678", "514 555 0199", "bonjour", "+12", "+509+34567890", "+1234567890123456"]) assert.equal(numero(t), null);
});
