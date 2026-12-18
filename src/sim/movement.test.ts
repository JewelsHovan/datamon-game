import { describe, expect, it } from "vitest";
import { MOVEMENT } from "../data/movement";
import {
  BUTTON_DOWN as D,
  BUTTON_LEFT as L,
  BUTTON_RIGHT as R,
  BUTTON_UP as U,
} from "./inputBits";
import { MAX_SEPARATION, WALL_LEFT, WALL_RIGHT, pushboxesOverlap } from "./physics";
import { fighterInfo } from "../data/fighters";
import { createSandboxState } from "./state";
import { step } from "./step";
import {
  SANDBOX_P1,
  SANDBOX_P2,
  SANDBOX_SCRIPT,
  SANDBOX_SCRIPT_SEED,
} from "./testing/sandboxScript";
import type { InputPair, SimState } from "./types";

function fresh(): SimState {
  return createSandboxState(7, SANDBOX_P1, SANDBOX_P2);
}

function repeat(state: SimState, frames: number, inputs: InputPair): SimState {
  let s = state;
  for (let i = 0; i < frames; i++) s = step(s, inputs);
  return s;
}

function withPositions(state: SimState, p1x: number, p2x: number): SimState {
  const s = structuredClone(state);
  s.fighters[0].x = p1x;
  s.fighters[1].x = p2x;
  s.fighters[0].facing = p1x < p2x ? 1 : -1;
  s.fighters[1].facing = p1x < p2x ? -1 : 1;
  return s;
}

describe("movement (A8)", () => {
  it("movement numbers match the spec 001 decisions (subpixels)", () => {
    expect(MOVEMENT).toMatchObject({
      floorY: 32000,
      stageWidth: 128000,
      screenMargin: 8000, // spec 001 R8: sized to the art (was 4000)
      walkForwardSpeed: 180, // spec 012: matched to the walk art stride (was 270)
      walkBackSpeed: 150, // spec 012 (was 200)
      jumpsquatFrames: 4,
      jumpLaunchSpeed: 1160,
      gravity: 58,
      jumpHorizontalSpeed: 330,
      landingFrames: 3,
      pushboxWidth: 4600,
    });
  });

  it("a neutral jump leaves the ground after the jumpsquat and lands on a fixed frame", () => {
    // Jump timing derived from the data: 4 jumpsquat frames, then exactly 40 airborne frames.
    expect(MOVEMENT.jumpsquatFrames).toBe(4);
    expect(MOVEMENT.gravity % 2).toBe(0);

    let s = fresh();
    const trace: { frame: number; state: string; y: number }[] = [];
    const pressFrame = s.frame + 1; // up is held on this step only
    s = step(s, [U, 0]);
    trace.push({ frame: s.frame, state: s.fighters[0].state, y: s.fighters[0].y });
    for (let i = 0; i < 60; i++) {
      s = step(s, [0, 0]);
      trace.push({ frame: s.frame, state: s.fighters[0].state, y: s.fighters[0].y });
    }
    const at = (frame: number) => trace.find((t) => t.frame === frame)!;

    // Frames pressFrame .. pressFrame+3: jumpsquat, still on the floor.
    for (let f = pressFrame; f <= pressFrame + 3; f++) {
      expect(at(f)).toMatchObject({ state: "jumpsquat", y: MOVEMENT.floorY });
    }
    // pressFrame+4: first airborne frame, off the floor.
    expect(at(pressFrame + 4).state).toBe("airborne");
    expect(at(pressFrame + 4).y).toBeLessThan(MOVEMENT.floorY);
    // Airborne through pressFrame+42, touching down on pressFrame+43 (40 airborne steps).
    for (let f = pressFrame + 4; f <= pressFrame + 42; f++) {
      expect(at(f).state).toBe("airborne");
      expect(at(f).y).toBeLessThan(MOVEMENT.floorY);
    }
    expect(at(pressFrame + 43)).toMatchObject({ state: "landing", y: MOVEMENT.floorY });
    // Concretely: pressing up on frame 1 lands on frame 44.
    expect(pressFrame).toBe(1);
    expect(at(44)).toMatchObject({ state: "landing", y: MOVEMENT.floorY });
    // Three landing frames, then idle.
    expect(at(pressFrame + 45).state).toBe("landing");
    expect(at(pressFrame + 46).state).toBe("idle");
    // Apex about 116 px above the floor.
    const apex = Math.min(...trace.map((t) => t.y));
    expect(MOVEMENT.floorY - apex).toBe(11600);
  });

  it("forward walk is faster than back walk", () => {
    const start = fresh();
    const p1x = start.fighters[0].x;
    const forward = repeat(start, 30, [R, 0]).fighters[0].x - p1x;
    const back = p1x - repeat(start, 30, [L, 0]).fighters[0].x;
    expect(forward).toBe(30 * MOVEMENT.walkForwardSpeed);
    expect(back).toBe(30 * MOVEMENT.walkBackSpeed);
    expect(forward).toBeGreaterThan(back);
  });

  it("walking back is relative to facing", () => {
    // P2 faces left, so holding right walks P2 back.
    const start = fresh();
    const s = repeat(start, 10, [0, R]);
    expect(s.fighters[1].state).toBe("walk_back");
    // Each fighter walks at its own percentage of the shared speed (spec 006).
    const speed = Math.floor((MOVEMENT.walkBackSpeed * fighterInfo(SANDBOX_P2).walkPct) / 100);
    expect(s.fighters[1].x - start.fighters[1].x).toBe(10 * speed);
  });

  it("a fighter held against a wall stays at the wall", () => {
    let s = withPositions(fresh(), 10000, 30000);
    for (let i = 0; i < 300; i++) {
      s = step(s, [L, 0]);
      expect(s.fighters[0].x).toBeGreaterThanOrEqual(WALL_LEFT);
    }
    expect(s.fighters[0].x).toBe(WALL_LEFT);
    expect(s.fighters[0].state).toBe("walk_back");

    let r = withPositions(fresh(), 98000, 118000);
    for (let i = 0; i < 300; i++) {
      r = step(r, [0, R]);
      expect(r.fighters[1].x).toBeLessThanOrEqual(WALL_RIGHT);
    }
    expect(r.fighters[1].x).toBe(WALL_RIGHT);
  });

  it("walking into the opponent pushes them; at the wall the walker is stopped", () => {
    let s = withPositions(fresh(), 60000, 65000);
    const p2Start = s.fighters[1].x;
    s = repeat(s, 60, [R, 0]);
    expect(s.fighters[1].x).toBeGreaterThan(p2Start);
    expect(s.fighters[1].x - s.fighters[0].x).toBe(MOVEMENT.pushboxWidth);

    let w = withPositions(fresh(), WALL_RIGHT - 8000, WALL_RIGHT);
    w = repeat(w, 120, [R, 0]);
    expect(w.fighters[1].x).toBe(WALL_RIGHT);
    expect(w.fighters[1].x - w.fighters[0].x).toBe(MOVEMENT.pushboxWidth);
  });

  it("separation never exceeds the screen limit", () => {
    expect(MAX_SEPARATION).toBe(48000);
    const sequences: InputPair[] = [
      [L, R], // both walk back
      [L, 0], // only P1 walks back
      [0, R], // only P2 walks back
      [U | L, U | R], // both jump back
      [U | L, 0],
    ];
    for (const inputs of sequences) {
      let s = fresh();
      for (let i = 0; i < 400; i++) {
        s = step(s, inputs);
        expect(Math.abs(s.fighters[1].x - s.fighters[0].x)).toBeLessThanOrEqual(MAX_SEPARATION);
      }
    }
    // Both walking back ends exactly at the limit.
    const s = repeat(fresh(), 400, [L, R]);
    expect(s.fighters[1].x - s.fighters[0].x).toBe(MAX_SEPARATION);
  });

  it("in the A5 sequence pushboxes overlap only while a jump passes over, then slide apart", () => {
    let s = createSandboxState(SANDBOX_SCRIPT_SEED, SANDBOX_P1, SANDBOX_P2);
    let checked = 0;
    let settling = 0;
    let lastOverlap = Infinity;
    for (const inputs of SANDBOX_SCRIPT) {
      s = step(s, inputs);
      const [p1, p2] = s.fighters;
      const airborne = p1.state === "airborne" || p2.state === "airborne";
      if (pushboxesOverlap(p1, p2) && !airborne) {
        // A landing overlap: shrinks every frame and is gone within four frames.
        const overlap = MOVEMENT.pushboxWidth - Math.abs(p2.x - p1.x);
        settling++;
        expect(settling, `frame ${s.frame}`).toBeLessThanOrEqual(4);
        expect(overlap, `frame ${s.frame}`).toBeLessThan(lastOverlap);
        lastOverlap = overlap;
      } else {
        settling = 0;
        lastOverlap = Infinity;
      }
      for (const f of s.fighters) {
        expect(f.x).toBeGreaterThanOrEqual(WALL_LEFT);
        expect(f.x).toBeLessThanOrEqual(WALL_RIGHT);
        expect(f.y).toBeLessThanOrEqual(MOVEMENT.floorY);
      }
      checked++;
    }
    expect(checked).toBe(600);
  });

  it("after jumping over the opponent, both fighters' facing flips on landing, not in the air", () => {
    // P1 forward-jumps from 76 px away, the A5 sequence's jump-over spacing.
    let s = withPositions(fresh(), 63450, 71050);
    s = step(s, [U | R, 0]);
    let crossedInAir = false;
    let landed = false;
    for (let i = 0; i < 60 && !landed; i++) {
      s = step(s, [0, 0]);
      const [p1, p2] = s.fighters;
      if (p1.state === "landing") {
        // The touchdown step: both have turned around.
        landed = true;
        expect(p1.facing).toBe(-1);
        expect(p2.facing).toBe(1);
        expect(p1.x).toBeGreaterThan(p2.x);
      } else {
        // Jumpsquat and every airborne step: facings unchanged, even after crossing.
        expect(p1.facing).toBe(1);
        expect(p2.facing).toBe(-1);
        if (p1.state === "airborne" && p1.x > p2.x) crossedInAir = true;
      }
    }
    expect(crossedInAir).toBe(true);
    expect(landed).toBe(true);
  });

  it("crouch holds the fighter in place and down beats forward", () => {
    const start = fresh();
    const s = repeat(start, 20, [D | R, 0]);
    expect(s.fighters[0].state).toBe("crouch");
    expect(s.fighters[0].x).toBe(start.fighters[0].x);
  });

  it("forward and back jumps travel 40 frames at the jump speed", () => {
    const start = fresh();
    const fwd = repeat(step(start, [U | R, 0]), 46, [0, 0]);
    expect(fwd.fighters[0].x - start.fighters[0].x).toBe(40 * MOVEMENT.jumpHorizontalSpeed);
    const back = repeat(step(start, [U | L, 0]), 46, [0, 0]);
    expect(start.fighters[0].x - back.fighters[0].x).toBe(40 * MOVEMENT.jumpHorizontalSpeed);
  });
});

describe("body collision: cross-ups, corners and walk-into", () => {
  const W = MOVEMENT.pushboxWidth;
  const CAP = MOVEMENT.pushResolvePerFrame;

  /** How far `jumper`'s forward jump travels with nobody in the way. */
  function jumpTravel(jumper: 0 | 1): number {
    let s = withPositions(fresh(), 20000, 68000);
    const x0 = s.fighters[jumper].x;
    const fwd = jumper === 0 ? R : L;
    s = step(s, jumper === 0 ? [U | fwd, 0] : [0, U | fwd]);
    s = repeat(s, 46, [0, 0]);
    return Math.abs(s.fighters[jumper].x - x0);
  }

  /**
   * `jumper` forward-jumps at the other fighter (standing at `targetX`) from a spot where the
   * unimpeded landing is `past` subpixels beyond the target's center (negative: short of it).
   * Returns the trace from the jump press until both have settled.
   */
  function jumpAt(jumper: 0 | 1, targetX: number, past: number) {
    const dir = jumper === 0 ? 1 : -1; // the jumper's forward direction in x
    const startX = targetX + dir * (past - jumpTravel(jumper));
    let s = jumper === 0 ? withPositions(fresh(), startX, targetX) : withPositions(fresh(), targetX, startX);
    const fwd = jumper === 0 ? R : L;
    s = step(s, jumper === 0 ? [U | fwd, 0] : [0, U | fwd]);
    const trace: SimState[] = [s];
    for (let i = 0; i < 60; i++) {
      s = step(s, [0, 0]);
      trace.push(s);
    }
    const target: 0 | 1 = jumper === 0 ? 1 : 0;
    const touchdown = trace.findIndex((t) => t.fighters[jumper].state === "landing");
    expect(touchdown).toBeGreaterThan(0);
    return { trace, touchdown, final: s, target, dir };
  }

  describe("cross-ups follow the jumper's center on landing", () => {
    for (const jumper of [0, 1] as const) {
      for (const past of [MOVEMENT.crossUpMargin + 100, 1000, 2000, 3000]) {
        it(`P${jumper + 1} landing ${past / 100} px past the center crosses up`, () => {
          const { trace, touchdown, final, target, dir } = jumpAt(jumper, 64000, past);
          // The jump passes over: the defender is not dragged while the jumper is in the air.
          for (const t of trace.slice(0, touchdown)) expect(t.fighters[target].x).toBe(64000);
          const [j, d] = [final.fighters[jumper], final.fighters[target]];
          expect(dir * (j.x - d.x)).toBe(W); // landed on the far side, pushed apart
          expect(j.facing).toBe(-dir); // and both turned around
          expect(d.facing).toBe(dir);
        });
      }
      for (const past of [-3000, -1000, 0, MOVEMENT.crossUpMargin]) {
        it(`P${jumper + 1} landing ${past / 100} px from the center does not cross up`, () => {
          const { trace, touchdown, final, target, dir } = jumpAt(jumper, 64000, past);
          for (const t of trace.slice(0, touchdown)) expect(t.fighters[target].x).toBe(64000);
          const [j, d] = [final.fighters[jumper], final.fighters[target]];
          expect(dir * (d.x - j.x)).toBe(W); // stayed in front
          expect(j.facing).toBe(dir);
          expect(d.facing).toBe(-dir);
        });
      }
    }

    it("a deep landing mid-screen slides apart over two frames, half each, without snapping", () => {
      const { trace, touchdown, final, target } = jumpAt(0, 64000, -500);
      for (let i = touchdown; i < trace.length; i++) {
        const [prev, cur] = [trace[i - 1]!, trace[i]!];
        expect(Math.abs(cur.fighters[target].x - prev.fighters[target].x)).toBeLessThanOrEqual(CAP);
      }
      expect(pushboxesOverlap(trace[touchdown + 1]!.fighters[0], trace[touchdown + 1]!.fighters[1])).toBe(false);
      expect(final.fighters[1].x - final.fighters[0].x).toBe(W);
    });
  });

  describe("corners: the attacker takes the whole push, a few frames at most", () => {
    for (const [jumper, wall] of [[0, WALL_RIGHT], [1, WALL_LEFT]] as const) {
      it(`P${jumper + 1} landing on a defender pinned at the ${wall === WALL_RIGHT ? "right" : "left"} wall`, () => {
        // Lands 15 px short of the cornered defender's center: 31 px of overlap.
        const { trace, touchdown, final, target, dir } = jumpAt(jumper, wall, -1500);
        const steps: number[] = [];
        for (let i = touchdown; i < trace.length; i++) {
          const [prev, cur] = [trace[i - 1]!, trace[i]!];
          expect(cur.fighters[target].x).toBe(wall); // the defender never moves
          if (i > touchdown) steps.push(dir * (prev.fighters[jumper].x - cur.fighters[jumper].x));
        }
        // Touchdown resolves the first slice, then the jumper slides back: no step over the cap,
        // overlap gone by the fourth frame, never pushed past contact.
        expect(Math.max(...steps)).toBeLessThanOrEqual(CAP);
        const settled = trace[touchdown + 3]!;
        expect(pushboxesOverlap(settled.fighters[0], settled.fighters[1])).toBe(false);
        expect(dir * (final.fighters[target].x - final.fighters[jumper].x)).toBe(W);
      });
    }

    it("landing exactly on a cornered defender never crosses up into the wall", () => {
      const { final } = jumpAt(0, WALL_RIGHT, 0);
      expect(final.fighters[1].x).toBe(WALL_RIGHT);
      expect(final.fighters[1].x - final.fighters[0].x).toBe(W);
      expect(final.fighters[0].facing).toBe(1);
    });

    it("a defender just off the wall who is crossed up gets pushed out, smoothly", () => {
      // P2 30 px off the right wall; P1 lands 20 px past their center, between P2 and the wall.
      const { trace, touchdown, final } = jumpAt(0, WALL_RIGHT - 3000, 2000);
      for (let i = touchdown; i < trace.length; i++) {
        const moved = Math.abs(trace[i]!.fighters[1].x - trace[i - 1]!.fighters[1].x);
        expect(moved).toBeLessThanOrEqual(CAP);
      }
      expect(final.fighters[0].x).toBe(WALL_RIGHT);
      expect(final.fighters[0].x - final.fighters[1].x).toBe(W);
    });
  });

  describe("only a forward jump passes over: neutral and back jumps keep their body", () => {
    for (const [label, p2x] of [["mid-screen", 64000], ["in the corner", WALL_RIGHT]] as const) {
      it(`a walker cannot slip under a neutral jump ${label} and swap sides`, () => {
        // QA F1: P1 holds forward into P2 while P2 neutral-jumps.
        let s = withPositions(fresh(), p2x - W, p2x);
        s = step(s, [R, U]);
        // Near the apex the jumper's feet clear the walker's head, so the walker can step under
        // them; the descent pushes the walker back out on their own side, never across.
        let closest = Infinity;
        for (let i = 0; i < 70; i++) {
          s = step(s, [R, 0]);
          closest = Math.min(closest, s.fighters[1].x - s.fighters[0].x);
        }
        expect(closest).toBeGreaterThan(-MOVEMENT.crossUpMargin);
        expect(s.fighters[0].facing).toBe(1);
        expect(s.fighters[1].facing).toBe(-1);
        expect(s.fighters[1].x - s.fighters[0].x).toBe(W);
        if (p2x === WALL_RIGHT) expect(s.fighters[1].x).toBe(WALL_RIGHT);
      });
    }
  });

  describe("walk-into pushes the opponent at a fixed fraction of walk speed", () => {
    it("P1 walking into idle P2 moves them walkPushPct of the walk speed every frame", () => {
      let s = withPositions(fresh(), 50000, 50000 + W);
      const walk = Math.floor((MOVEMENT.walkForwardSpeed * fighterInfo(SANDBOX_P1).walkPct) / 100);
      const push = Math.floor((walk * MOVEMENT.walkPushPct) / 100);
      expect(push).toBeGreaterThan(0);
      s = step(s, [R, 0]); // walk starts
      for (let i = 0; i < 40; i++) {
        const before = s;
        s = step(s, [R, 0]);
        expect(s.fighters[0].state).toBe("walk_forward");
        expect(s.fighters[1].x - before.fighters[1].x).toBe(push);
        expect(s.fighters[0].x - before.fighters[0].x).toBe(push);
        expect(s.fighters[1].x - s.fighters[0].x).toBe(W);
      }
    });

    it("P2 walking into crouching P1 pushes them the same way", () => {
      let s = withPositions(fresh(), 70000, 70000 + W);
      const walk = Math.floor((MOVEMENT.walkForwardSpeed * fighterInfo(SANDBOX_P2).walkPct) / 100);
      const push = Math.floor((walk * MOVEMENT.walkPushPct) / 100);
      s = repeat(s, 2, [D, L]);
      for (let i = 0; i < 40; i++) {
        const before = s;
        s = step(s, [D, L]);
        expect(s.fighters[0].state).toBe("crouch");
        expect(before.fighters[0].x - s.fighters[0].x).toBe(push);
        expect(s.fighters[1].x - s.fighters[0].x).toBe(W);
      }
    });

    it("two fighters walking into each other split the push: only the speed difference moves them", () => {
      let s = withPositions(fresh(), 60000, 60000 + W);
      const speed = (slug: string) => Math.floor((MOVEMENT.walkForwardSpeed * fighterInfo(slug).walkPct) / 100);
      const drift = Math.abs(speed(SANDBOX_P1) - speed(SANDBOX_P2));
      s = repeat(s, 2, [R, L]);
      for (let i = 0; i < 30; i++) {
        const before = s;
        s = step(s, [R, L]);
        expect(Math.abs(s.fighters[0].x - before.fighters[0].x)).toBeLessThanOrEqual((drift >> 1) + 1);
        expect(s.fighters[1].x - s.fighters[0].x).toBe(W);
      }
    });
  });
});
