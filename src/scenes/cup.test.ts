import { describe, expect, it } from "vitest";
import type { CpuController, CpuLevel } from "../ai/cpu";
import { getPeople } from "../data/catalog";
import { ControlBindings } from "../input/bindings";
import { BUTTON_DOWN, BUTTON_LEFT, BUTTON_PUNCH, BUTTON_RIGHT, BUTTON_UP } from "../input/bits";
import type { AtlasImage, ClipSet } from "../render/clips";
import type { PlayerIndex } from "../sim/types";
import { Cup } from "./cup";
import { RESULTS_DELAY, type FightScene } from "./fight";
import { SceneManager, type GameServices } from "./manager";
import { fighterInfo } from "./roster";
import { VERSUS_FRAMES } from "./versus";

const P = BUTTON_PUNCH;

function fakeSet(slug: string): ClipSet {
  return { slug, source: "manifest", atlas: { width: 1, height: 1 } as unknown as AtlasImage, artFacing: 1, clips: {} };
}

function cupTestServices(playable = new Set(["julien-hovan", "jewoo-lee"])): GameServices {
  const heldKeys = new Set<string>();
  return {
    people: getPeople(),
    bindings: new ControlBindings(null),
    playable: () => playable,
    loadFight: async (p1, p2) => ({ clipSets: [fakeSet(p1.slug), fakeSet(p2.slug)], effects: null, portraits: [null, null] }),
    hasPad: () => false,
    heldKeys: () => heldKeys,
    random: () => 0,
    newSeed: () => 11,
    createCpu(level: CpuLevel): CpuController {
      return { level, decide: () => 0 };
    },
    info: fighterInfo,
    art: null,
    hooks: {},
  };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function press(m: SceneManager, bits: number): void {
  m.step([bits, 0]);
  m.step([0, 0]);
}

function idle(m: SceneManager, n = 1): void {
  for (let i = 0; i < n; i++) m.step([0, 0]);
}

async function throughVersus(m: SceneManager): Promise<FightScene> {
  expect(m.scene.name).toBe("versus");
  idle(m, VERSUS_FRAMES);
  await flush();
  idle(m, 1);
  expect(m.scene.name).toBe("fight");
  return m.scene as FightScene;
}

function finishBout(m: SceneManager, winner: PlayerIndex): void {
  const fight = m.scene as FightScene;
  const round = fight.state.round;
  round.wins = winner === 0 ? [2, 0] : [0, 2];
  round.phase = "matchover";
  round.phaseFrame = RESULTS_DELAY;
  idle(m, 1);
  expect(m.scene.name).toBe("results");
  press(m, P);
  expect(m.scene.name).toBe("cupBracket");
}

function fakeCtx(drawn: string[]): CanvasRenderingContext2D {
  return {
    font: "",
    textAlign: "left",
    textBaseline: "top",
    fillStyle: "",
    globalAlpha: 1,
    filter: "",
    imageSmoothingEnabled: false,
    save() {},
    restore() {},
    translate() {},
    scale() {},
    fillRect() {},
    drawImage() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    fillText(s: string) {
      drawn.push(s);
    },
  } as unknown as CanvasRenderingContext2D;
}

describe("Office Cup spectator mode (spec 022 R2)", () => {
  it("ALL CPU action sets every slot to CPU while preserving fighter picks, difficulty, and editability (A2)", async () => {
    const m = new SceneManager(cupTestServices());
    m.toCupSetup();
    expect(m.scene.name).toBe("cupSetup");

    const drawn: string[] = [];
    m.scene.render(fakeCtx(drawn), 0);
    expect(drawn).toContain("START CUP");
    expect(drawn).toContain("ALL CPU");

    // Fix slot 1 fighter to Jewoo Lee (choices: [null, julien-hovan, jewoo-lee] or sorted by catalog),
    // toggle slot 2 to human, and set CPU difficulty to Hard.
    press(m, BUTTON_RIGHT);
    press(m, BUTTON_RIGHT);
    const fixedSlug = (m.scene.debug?.() as { slots: { slug: string | null }[] }).slots[0]!.slug;
    expect(fixedSlug).not.toBeNull();
    press(m, BUTTON_DOWN);
    press(m, P); // focus control field
    press(m, BUTTON_LEFT);
    for (let i = 0; i < 3; i++) press(m, BUTTON_DOWN);
    press(m, BUTTON_RIGHT);
    expect(m.scene.debug?.()).toMatchObject({
      row: 4,
      level: "hard",
      slots: [
        { cpu: false, slug: fixedSlug },
        { cpu: false, slug: null },
        { cpu: true, slug: null },
        { cpu: true, slug: null },
      ],
    });

    // Move to bottom action row (START CUP), switch right to ALL CPU, and activate it.
    press(m, BUTTON_DOWN);
    expect(m.scene.debug?.()).toMatchObject({ row: 5, action: "start" });
    press(m, BUTTON_RIGHT);
    expect(m.scene.debug?.()).toMatchObject({ row: 5, action: "allCpu" });
    press(m, P);

    expect(m.scene.name).toBe("cupSetup");
    expect(m.scene.debug?.()).toMatchObject({
      row: 5,
      action: "allCpu",
      level: "hard",
      slots: [
        { cpu: true, slug: fixedSlug },
        { cpu: true, slug: null },
        { cpu: true, slug: null },
        { cpu: true, slug: null },
      ],
    });

    // Slots remain editable after ALL CPU: move up to slot 4, toggle control to HUMAN, then re-apply ALL CPU.
    press(m, BUTTON_UP);
    press(m, BUTTON_UP);
    press(m, BUTTON_LEFT);
    expect(m.scene.debug?.()).toMatchObject({
      row: 3,
      slots: [
        { cpu: true, slug: fixedSlug },
        { cpu: true, slug: null },
        { cpu: true, slug: null },
        { cpu: false, slug: null },
      ],
    });
    press(m, BUTTON_DOWN);
    press(m, BUTTON_DOWN);
    expect(m.scene.debug?.()).toMatchObject({ row: 5, action: "start" });
    press(m, BUTTON_RIGHT);
    press(m, P); // ALL CPU again
    press(m, BUTTON_LEFT);
    expect(m.scene.debug?.()).toMatchObject({ row: 5, action: "start" });
    press(m, P); // START CUP

    expect(m.scene.name).toBe("cupBracket");
    expect(m.scene.debug?.()).toMatchObject({
      next: 0,
      item: "WATCH SEMIFINAL A",
      entrants: [
        { cpu: true, slug: fixedSlug },
        { cpu: true, slug: "julien-hovan" },
        { cpu: true, slug: "julien-hovan" },
        { cpu: true, slug: "julien-hovan" },
      ],
    });

    // Semifinal A: Watch -> zero human seats -> entrant 2 wins.
    press(m, P);
    const semiA = await throughVersus(m);
    expect(semiA.humans).toEqual([]);
    expect(semiA.cpu.map((c) => c?.level ?? null)).toEqual(["hard", "hard"]);
    finishBout(m, 1);

    // Semifinal B: Watch (mirror match) -> zero human seats -> entrant 4 (index 3) wins.
    expect(m.scene.debug?.()).toMatchObject({ next: 1, item: "WATCH SEMIFINAL B" });
    press(m, P);
    const semiB = await throughVersus(m);
    expect(semiB.humans).toEqual([]);
    finishBout(m, 1);

    // Final: Watch (mirror match between entrant 2 and entrant 4) -> entrant 4 wins by entrant ID.
    expect(m.scene.debug?.()).toMatchObject({ next: 2, item: "WATCH FINAL" });
    press(m, P);
    const final = await throughVersus(m);
    expect(final.humans).toEqual([]);
    finishBout(m, 1);

    expect(m.scene.debug?.()).toMatchObject({ next: null, winners: [1, 3, 3], item: "NEW CUP" });
    expect(m.scene.describe?.()).toContain("entrant 4, wins the Office Cup");
  });

  it("labels Watch only for CPU-only bouts and Play when any human is in the bout (R2, A6)", () => {
    const services = cupTestServices();
    const julien = services.people.find((p) => p.slug === "julien-hovan")!;
    const jewoo = services.people.find((p) => p.slug === "jewoo-lee")!;

    // Entrants: [CPU, CPU, CPU, HUMAN]
    const mixed = new Cup(
      [
        { cpu: true, person: julien },
        { cpu: true, person: jewoo },
        { cpu: true, person: julien },
        { cpu: false, person: jewoo },
      ],
      "normal",
    );
    const m = new SceneManager(services);

    m.toCupBracket(mixed);
    expect(m.scene.debug?.()).toMatchObject({ next: 0, item: "WATCH SEMIFINAL A" });
    expect(mixed.isCpuOnly(0)).toBe(true);
    expect(mixed.isCpuOnly(1)).toBe(false);

    // Entrant 0 (CPU) wins Semifinal A.
    const matchA = mixed.match(1)!;
    expect(matchA.cup?.cpu).toEqual(["normal", "normal"]);
    mixed.record(matchA, 0);
    m.toCupBracket(mixed);
    // Semifinal B has CPU on left, HUMAN on right -> PLAY SEMIFINAL B.
    expect(m.scene.debug?.()).toMatchObject({ next: 1, item: "PLAY SEMIFINAL B" });

    // If the right-side human wins Semifinal B, Final is PLAY FINAL.
    const matchB = mixed.match(2)!;
    expect(matchB.cup?.cpu).toEqual(["normal", null]);
    mixed.record(matchB, 1);
    m.toCupBracket(mixed);
    expect(m.scene.debug?.()).toMatchObject({ next: 2, item: "PLAY FINAL" });

    // If a CPU had won Semifinal B instead, Final would be WATCH FINAL.
    const cpuFinal = new Cup(mixed.entrants, "normal");
    cpuFinal.record(cpuFinal.match(1)!, 0); // entrant 0 (CPU)
    cpuFinal.record(cpuFinal.match(2)!, 0); // entrant 2 (CPU)
    m.toCupBracket(cpuFinal);
    expect(m.scene.debug?.()).toMatchObject({ next: 2, item: "WATCH FINAL" });
  });
});
