// Movement, gravity, pushboxes, stage walls, the screen-width separation limit
// and facing. Integer subpixels only.
import { fighterInfo } from "../data/fighters";
import { MOVEMENT } from "../data/movement";
import { canTurn, isAirborne, landFighter } from "./fighter";
import { clampInt } from "./fixed";
import type { FighterState, PlayerIndex, SimEvent } from "./types";

/** Leftmost and rightmost x a fighter's center may reach (the stage walls). */
export const WALL_LEFT = MOVEMENT.screenMargin;
export const WALL_RIGHT = MOVEMENT.stageWidth - MOVEMENT.screenMargin;

/** Largest allowed distance between the two fighters' centers. */
export const MAX_SEPARATION = MOVEMENT.screenWidth - 2 * MOVEMENT.screenMargin;

const HALF_PUSH = MOVEMENT.pushboxWidth >> 1;

/**
 * Applies velocity and gravity. Airborne fighters follow an exact parabola
 * (y += vy + g/2, then vy += g), so a jump lasts a whole number of frames.
 */
export function applyMovement(f: FighterState, player: PlayerIndex, events: SimEvent[]): void {
  f.x += f.vx;
  if (!isAirborne(f)) return;
  const g = MOVEMENT.gravity + fighterInfo(f.slug).gravityOffset;
  f.y += f.vy + (g >> 1);
  f.vy += g;
  if (f.y >= MOVEMENT.floorY) landFighter(f, player, events);
}

export interface Pushbox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function pushboxHeight(f: FighterState): number {
  if (isAirborne(f)) return MOVEMENT.pushboxHeightAirborne;
  if (f.state === "crouch") return MOVEMENT.pushboxHeightCrouching;
  return MOVEMENT.pushboxHeightStanding;
}

/** The fighter's pushbox in subpixels, feet at the bottom edge. */
export function pushboxOf(f: FighterState): Pushbox {
  return {
    left: f.x - HALF_PUSH,
    right: f.x + HALF_PUSH,
    top: f.y - pushboxHeight(f),
    bottom: f.y,
  };
}

export function pushboxesOverlap(a: FighterState, b: FighterState): boolean {
  const pa = pushboxOf(a);
  const pb = pushboxOf(b);
  return pa.left < pb.right && pb.left < pa.right && pa.top < pb.bottom && pb.top < pa.bottom;
}

function clampToWalls(f: FighterState): void {
  f.x = clampInt(f.x, WALL_LEFT, WALL_RIGHT);
}

/**
 * Keeps both fighters on screen: each stays within MAX_SEPARATION / 2 of the
 * previous frame's midpoint, which acts like the screen edges. A fighter
 * moving away from a stationary opponent stops at the edge instead of
 * dragging them, and the distance can never exceed MAX_SEPARATION.
 */
function clampToScreen(f: FighterState, previousMid: number): void {
  const half = MAX_SEPARATION >> 1;
  f.x = clampInt(f.x, previousMid - half, previousMid + half);
}

function isGrounded(f: FighterState): boolean {
  return f.y >= MOVEMENT.floorY && !isAirborne(f);
}

/**
 * A forward jump over a grounded opponent: they pass over and separate on landing. Facing does not
 * turn in the air, so "forward" stays toward the side the jump started from. Neutral and back
 * jumps keep their body, so a walker cannot slip under them and swap sides.
 */
function jumpingOver(jumper: FighterState, other: FighterState): boolean {
  return isAirborne(jumper) && jumper.vx * jumper.facing > 0 && isGrounded(other);
}

/**
 * A neutral or back jump over a grounded opponent never swaps sides: whoever slipped under
 * near the apex is pushed back out on their own side as the jumper comes down.
 */
function holdsSide(jumper: FighterState, other: FighterState): boolean {
  return isAirborne(jumper) && jumper.vx * jumper.facing <= 0 && isGrounded(other);
}

/** A jumper in the air or on their touchdown step, whose facing still points at their start side. */
function isJumper(f: FighterState): boolean {
  return isAirborne(f) || (f.state === "landing" && f.stateFrame === 0);
}

/**
 * Which side of `a` fighter `b` is pushed to: +1 right, -1 left. It is the side
 * b's center is on, except when the centers are within MOVEMENT.crossUpMargin:
 * then a jumper goes back to the side they jumped from (their facing, which
 * only turns once both are on the ground), so only a landing clearly past the
 * opponent's center crosses up. Between grounded fighters, b goes the way a faces.
 * A neutral or back jump keeps both on their start sides (holdsSide).
 */
function sideOf(a: FighterState, b: FighterState): 1 | -1 {
  if (holdsSide(a, b)) return a.facing;
  if (holdsSide(b, a)) return b.facing === 1 ? -1 : 1;
  const dx = b.x - a.x;
  if (dx > MOVEMENT.crossUpMargin) return 1;
  if (dx < -MOVEMENT.crossUpMargin) return -1;
  if (isJumper(b) && !isJumper(a)) return b.facing === 1 ? -1 : 1;
  return a.facing;
}

/** How far `f` can move toward `dir` before reaching a stage wall. */
function roomToWall(f: FighterState, dir: 1 | -1): number {
  return dir === 1 ? WALL_RIGHT - f.x : f.x - WALL_LEFT;
}

/** Walking forward into an opponent who is grounded and not coming the other way. */
function walksInto(walker: FighterState, other: FighterState, toward: 1 | -1): boolean {
  return walker.state === "walk_forward" && isGrounded(other) && other.vx * toward >= 0;
}

/**
 * Pushes overlapping pushboxes apart horizontally:
 * - a jumper over a grounded opponent is not pushed until they land (see sideOf);
 * - walking into an opponent pushes them at MOVEMENT.walkPushPct of the walk speed;
 * - otherwise the push is split half each;
 * - a fighter pinned at a wall hands their share to the other one;
 * - nobody moves more than MOVEMENT.pushResolvePerFrame in one step, so a deep
 *   overlap (a landing, a corner) slides apart over a few frames.
 */
function separatePushboxes(a: FighterState, b: FighterState): void {
  if (!pushboxesOverlap(a, b)) return;
  if (jumpingOver(a, b) || jumpingOver(b, a)) return;
  const side = sideOf(a, b);
  const overlap = MOVEMENT.pushboxWidth - side * (b.x - a.x);

  let moveA: number;
  let moveB: number;
  if (walksInto(a, b, side)) {
    moveB = Math.min(overlap, Math.floor((Math.abs(a.vx) * MOVEMENT.walkPushPct) / 100));
    moveA = overlap - moveB;
  } else if (walksInto(b, a, side === 1 ? -1 : 1)) {
    moveA = Math.min(overlap, Math.floor((Math.abs(b.vx) * MOVEMENT.walkPushPct) / 100));
    moveB = overlap - moveA;
  } else {
    moveA = overlap >> 1;
    moveB = overlap - moveA;
  }

  // a moves away from b (toward -side), b away from a (toward side). A wall takes no push.
  const roomA = roomToWall(a, side === 1 ? -1 : 1);
  const roomB = roomToWall(b, side);
  if (moveA > roomA) {
    moveB += moveA - roomA;
    moveA = roomA;
  }
  if (moveB > roomB) {
    moveA = Math.min(roomA, moveA + moveB - roomB);
    moveB = roomB;
  }

  const cap = MOVEMENT.pushResolvePerFrame;
  a.x -= side * Math.min(moveA, cap);
  b.x += side * Math.min(moveB, cap);
}

/** Screen limit, walls, then pushboxes, in that order. */
export function resolveSpacing(fighters: [FighterState, FighterState], previousMid: number): void {
  const [a, b] = fighters;
  clampToScreen(a, previousMid);
  clampToScreen(b, previousMid);
  clampToWalls(a);
  clampToWalls(b);
  separatePushboxes(a, b);
}

/** Midpoint between the two fighters (rounded down). */
export function midpoint(fighters: readonly [FighterState, FighterState]): number {
  return Math.floor((fighters[0].x + fighters[1].x) / 2);
}

/**
 * Fighters face each other, but only turn while both are on the ground: a
 * jump over the opponent swaps their facing when the jumper lands. A fighter
 * mid-attack, stunned or downed does not turn.
 */
export function updateFacing(fighters: [FighterState, FighterState]): void {
  const [a, b] = fighters;
  if (isAirborne(a) || isAirborne(b)) return;
  // Attacking, stunned or downed fighters keep their facing until they can act again.
  if (b.x > a.x) {
    if (canTurn(a.state)) a.facing = 1;
    if (canTurn(b.state)) b.facing = -1;
  } else if (b.x < a.x) {
    if (canTurn(a.state)) a.facing = -1;
    if (canTurn(b.state)) b.facing = 1;
  }
}
