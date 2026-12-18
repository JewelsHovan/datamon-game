// Spec 021: verifies all 6 stages render cleanly with their tailored floor styles,
// ambience (normal and reduced-effects), preloaded art, and accurate stageInfo() parallax offsets.
import { afterEach, describe, expect, it } from "vitest";
import { CUP_STAGES, resolveStage, STAGES, type StageDef } from "../data/stages";
import type { AtlasImage } from "./clips";
import { drawStage, setActiveStageArt, stageInfo, type StageArt } from "./stage";

function fakeArt(def: StageDef): StageArt {
  return {
    id: def.id,
    name: def.name,
    layers: [
      { img: { width: 864, height: 360 } as unknown as AtlasImage, factor: 0.35, y: 0 },
      { img: { width: 1088, height: 360 } as unknown as AtlasImage, factor: 0.7, y: 0 },
    ],
    floorColor: def.floorColor,
    floorStyle: def.floorStyle,
    ambience: def.ambience,
    veilColor: def.veilColor,
    walkerTint: def.walkerTint,
    walkerSeed: def.walkerSeed,
    midWidth: 1088,
    walkers: null,
  };
}

function fakeCtx() {
  const fills: { style: string; x: number; y: number; w: number; h: number }[] = [];
  const draws: { x: number; y: number }[] = [];
  const raw = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      fills.push({ style: String(raw.fillStyle), x, y, w, h });
    },
    drawImage(_img: unknown, x: number, y: number) {
      draws.push({ x, y });
    },
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  return { ctx: raw as unknown as CanvasRenderingContext2D, fills, draws };
}

describe("multi-stage renderer (spec 021)", () => {
  afterEach(() => setActiveStageArt(null));

  it("exposes 6 unique arenas with distinct Office Cup progression", () => {
    expect(STAGES).toHaveLength(6);
    expect(new Set(STAGES.map((s) => s.id)).size).toBe(6);
    expect(new Set(STAGES.map((s) => s.floorStyle)).size).toBe(6);
    expect(new Set(STAGES.map((s) => s.ambience)).size).toBe(6);
    expect(new Set(CUP_STAGES).size).toBe(3);
    for (const id of CUP_STAGES) expect(resolveStage(id).id).toBe(id);
  });

  for (const def of STAGES) {
    it(`renders ${def.id} with preloaded parallax art, ambience, floor style, and reduced-effects mode`, () => {
      const art = fakeArt(def);
      const { ctx, fills, draws } = fakeCtx();
      drawStage(ctx, { x: 320, y: 0 }, ["julien-hovan", "pentcho-tchomakov"], { art, reducedEffects: false });
      expect(draws).toEqual([
        { x: -112, y: 0 },
        { x: -224, y: 0 },
      ]);
      expect(stageInfo()).toMatchObject({
        id: def.id,
        name: def.name,
        loaded: true,
        cameraX: 320,
        layerOffsets: [112, 224, 320],
      });
      expect(fills.some((f) => f.style === def.floorColor)).toBe(true);
      expect(fills.some((f) => f.style === def.veilColor)).toBe(true);

      // Reduced effects renders cleanly without throwing and stays calmer.
      fills.length = 0;
      drawStage(ctx, { x: 160, y: 0 }, ["julien-hovan"], { art, reducedEffects: true });
      expect(stageInfo().layerOffsets).toEqual([56, 112, 160]);
      expect(fills.some((f) => f.style === def.floorColor)).toBe(true);
    });
  }
});
