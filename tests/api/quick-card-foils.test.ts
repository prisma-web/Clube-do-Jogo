import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { QUICK_CARD_FOILS, type QuickCardFoil } from "@clube-do-jogo/domain";
import { BACK_EDGE, BACK_FOIL, BACK_SWEEP, GLARE_LAYERS, enamel, foilRecipe, type FoilLayer } from "../../apps/web/src/components/quick-card/foils";

interface OldLayer {
  readonly blend: string;
  readonly background: string;
  readonly mx: number;
  readonly my: number;
  readonly o0: number;
  readonly o1: number;
  readonly backgroundBlend?: string;
}

interface OldRecipe {
  readonly art: readonly OldLayer[];
  readonly frame: readonly OldLayer[] | null;
  readonly edge: string;
  readonly edgeBoost: boolean;
  readonly gold: boolean;
}

interface Golden {
  readonly [key: string]: unknown;
  readonly back: { readonly foil: readonly OldLayer[]; readonly sweep: OldLayer; readonly edge: string };
  readonly enamel: { readonly gold: { hi: string; lo: string }; readonly plain: { hi: string; lo: string } };
}

const golden: Golden = JSON.parse(readFileSync(new URL("./fixtures/quick-card-foils.json", import.meta.url), "utf8"));

const normalize = (css: string) => css.replace(/-?\d*\.?\d+(e-?\d+)?/g, (token) => String(parseFloat(token))).replace(/(\d)%/g, "$1");

function sameLayer(actual: FoilLayer, expected: OldLayer, label: string) {
  assert.equal(actual.blend, expected.blend, `${label} blend`);
  assert.equal(normalize(actual.background), normalize(expected.background), `${label} background`);
  assert.deepEqual([actual.mx, actual.my, actual.o0, actual.o1], [expected.mx, expected.my, expected.o0, expected.o1], `${label} motion`);
  assert.equal(actual.backgroundBlend, expected.backgroundBlend, `${label} background blend`);
}

function oldRecipe(foil: QuickCardFoil, seed: number): OldRecipe {
  const value = golden[`${foil}:${seed}`];
  assert.ok(value, `golden for ${foil}:${seed}`);
  return JSON.parse(JSON.stringify(value));
}

for (const foil of QUICK_CARD_FOILS) {
  for (const seed of [1, 123456789]) {
    test(`${foil} foil at seed ${seed} serializes to the CSS it always had`, () => {
      const expected = oldRecipe(foil, seed);
      const actual = foilRecipe(foil, seed);
      assert.equal(actual.art.length, expected.art.length);
      expected.art.forEach((layer, index) => sameLayer(actual.art[index], layer, `art ${index}`));
      assert.equal(actual.frame?.length, expected.frame?.length);
      expected.frame?.forEach((layer, index) => sameLayer(actual.frame![index], layer, `frame ${index}`));
      assert.equal(actual.gold, expected.gold);
      const ring = expected.edgeBoost ? { mx: -40, my: -30, o0: 1, o1: 1 } : { mx: -30, my: -22, o0: 0.85, o1: 1 };
      sameLayer(actual.edge, { blend: "normal", background: expected.edge, ...ring }, "edge");
    });
  }
}

test("the glare layers keep the gradients the stylesheet used to hold", () => {
  assert.deepEqual(
    GLARE_LAYERS.map((layer) => layer.className),
    ["qc-glare", "qc-glare2"],
  );
  sameLayer(
    GLARE_LAYERS[0],
    {
      blend: "overlay",
      background: "radial-gradient(circle at 50% 50%, rgb(255 255 255 / 0.95) 0%, rgb(255 255 255 / 0.45) 9%, rgb(255 255 255 / 0) 26%)",
      mx: 22,
      my: 22,
      o0: 0,
      o1: 0.9,
    },
    "glare",
  );
  sameLayer(
    GLARE_LAYERS[1],
    {
      blend: "screen",
      background: "radial-gradient(circle at 50% 50%, rgb(255 255 255 / 0.34) 0%, rgb(255 255 255 / 0.1) 10%, rgb(255 255 255 / 0) 22%)",
      mx: 22,
      my: 22,
      o0: 0,
      o1: 0.8,
    },
    "glare2",
  );
});

test("the card back keeps its foil, sweep and edge", () => {
  assert.equal(BACK_FOIL.length, golden.back.foil.length);
  golden.back.foil.forEach((layer, index) => sameLayer(BACK_FOIL[index], layer, `back ${index}`));
  sameLayer(BACK_SWEEP, golden.back.sweep, "sweep");
  sameLayer(BACK_EDGE, { blend: "normal", background: golden.back.edge, mx: -30, my: -22, o0: 0.85, o1: 1 }, "back edge");
});

test("enamel colours serialize as CSS", () => {
  assert.deepEqual(enamel(10, true), golden.enamel.gold);
  assert.deepEqual(enamel(-20, false), golden.enamel.plain);
});
