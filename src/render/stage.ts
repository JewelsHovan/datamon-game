// The stage (spec 009, spec 021): painted parallax layers generated through the art pipeline
// (public/stages/<id>/), coworkers walking past in front of the furniture (darkened, behind the
// fighters), stage-tuned ambient motion, a readability dimming pass, and a material-matched floor
// on the sim's floor line. Everything it draws is named by public/stages/<id>/manifest.json
// (spec 013). Preloaded stage art can be passed into drawStage for zero-flash fight starts;
// without it, drawStage lazily loads the requested stage and falls back to the gradient until ready.
import { MOVEMENT } from "../data/movement";
import {
  DEFAULT_STAGE_ID,
  resolveStage,
  type FloorStyle,
  type StageAmbience,
  type StageId,
} from "../data/stages";
import { SUBPX } from "../sim/fixed";
import { STAGE_WIDTH_PX, type Camera } from "./camera";
import { artUrl, browserClipDeps, type AtlasImage, type ClipLoaderDeps } from "./clips";
import { VIEW_HEIGHT, VIEW_WIDTH } from "./screen";
import { createWalkers, stepWalkers, type WalkerState } from "./stageWalkers";

export const FLOOR_Y_PX = MOVEMENT.floorY / SUBPX;
const MARKER_SPACING = 80;
export const STAGE_ID: StageId = DEFAULT_STAGE_ID;
const WALKER_COUNT = 4;
/** Feet of the walkers in mid-layer pixels (just behind the fighters' floor line for depth). */
const WALKER_FLOOR = 308;

/** A frame in the walker strip, already at walker scale; (ax, ay) is the feet center on the floor. */
export interface WalkerFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  ax: number;
  ay: number;
}

export interface StageManifest {
  stage?: string;
  name?: string;
  shortName?: string;
  subtitle?: string;
  version: number;
  floorColor: string;
  floorStyle?: FloorStyle;
  ambience?: StageAmbience;
  veilColor?: string;
  walkerTint?: string;
  thumb?: string;
  layers: { id: string; file: string; w: number; factor: number; y: number }[];
  /** The walker strip: one entry per cast member, four right-facing walk frames each; `stand` is the standing frame. */
  walkers: { file: string; stand: number; cast: { slug: string; frames: WalkerFrame[] }[] } | null;
}

interface Layer {
  img: AtlasImage;
  factor: number;
  y: number;
}

export interface StageArt {
  id: StageId;
  name: string;
  layers: Layer[];
  floorColor: string;
  floorStyle: FloorStyle;
  ambience: StageAmbience;
  veilColor: string;
  walkerTint: string;
  walkerSeed: number;
  midWidth: number;
  walkers: { strip: AtlasImage; stand: number; cast: { slug: string; frames: WalkerFrame[] }[] } | null;
}

export interface StageDrawOptions {
  stageId?: StageId;
  art?: StageArt | null;
  reducedEffects?: boolean;
}

interface Stage extends StageArt {
  /** The walker strip darkened once, so background people sit behind the fighters in depth. */
  dimmed: HTMLCanvasElement | null;
  walkerState: WalkerState | null;
}

let stage: Stage | null = null;
let loadingId: StageId | null = null;
let loadingPromise: Promise<StageArt | null> | null = null;
let pendingReaction: { xSubpx: number; frames: number } | null = null;
let sky: CanvasGradient | null = null;
let skyCtx: CanvasRenderingContext2D | null = null;
let frame = 0;

/** What the last drawn stage frame showed (browser checks read it through `window.__game.info()`). */
export interface StageInfo {
  id: StageId;
  name: string;
  loaded: boolean;
  cameraX: number;
  /** Layer offsets in px, far to near (parallax: each layer shifts by its own amount). */
  layerOffsets: number[];
  /** Walkers on the mid layer: screen x of their feet, and whether they stopped to watch a reaction. */
  walkers: { screenX: number; onScreen: boolean; watching: boolean }[];
}
let lastInfo: StageInfo = {
  id: STAGE_ID,
  name: resolveStage(STAGE_ID).name,
  loaded: false,
  cameraX: 0,
  layerOffsets: [],
  walkers: [],
};

export function stageInfo(): StageInfo {
  return { ...lastInfo, layerOffsets: [...lastInfo.layerOffsets], walkers: lastInfo.walkers.map((w) => ({ ...w })) };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isFile = (v: unknown): v is string => typeof v === "string" && /^[\w.-]+$/.test(v);
const FLOOR_STYLES: readonly FloorStyle[] = ["wood", "slate", "grid", "cafe", "platform", "plaza"];
const AMBIENCES: readonly StageAmbience[] = ["office", "rooftop", "server", "lounge", "metro", "plaza"];

function parseWalkerFrame(f: unknown): WalkerFrame | null {
  if (!isRecord(f)) return null;
  const { x, y, w, h, ax, ay } = f;
  if (![x, y, w, h, ax, ay].every(isNum) || (w as number) <= 0 || (h as number) <= 0) return null;
  return { x, y, w, h, ax, ay } as WalkerFrame;
}

/** Validates the stage manifest the art pipeline writes; null when it is unusable. A bad walkers block only drops the walkers. */
export function parseStageManifest(data: unknown): StageManifest | null {
  if (!isRecord(data) || !Array.isArray(data.layers) || typeof data.floorColor !== "string") return null;
  const layers: StageManifest["layers"] = [];
  for (const l of data.layers) {
    if (!isRecord(l) || typeof l.id !== "string" || !isFile(l.file) || !isNum(l.w) || !isNum(l.factor) || !isNum(l.y)) return null;
    layers.push({ id: l.id, file: l.file, w: l.w, factor: l.factor, y: l.y });
  }
  if (layers.length === 0) return null;
  let walkers: StageManifest["walkers"] = null;
  const wk = data.walkers;
  if (isRecord(wk) && isFile(wk.file) && Array.isArray(wk.cast)) {
    const cast: { slug: string; frames: WalkerFrame[] }[] = [];
    for (const c of wk.cast) {
      if (!isRecord(c) || typeof c.slug !== "string" || !Array.isArray(c.frames)) continue;
      const frames = c.frames.map(parseWalkerFrame);
      if (frames.length > 0 && frames.every((f) => f !== null)) cast.push({ slug: c.slug, frames: frames as WalkerFrame[] });
    }
    if (cast.length > 0) walkers = { file: wk.file, stand: isNum(wk.stand) ? wk.stand : 0, cast };
  }
  const floorStyle = typeof data.floorStyle === "string" && (FLOOR_STYLES as readonly string[]).includes(data.floorStyle)
    ? (data.floorStyle as FloorStyle)
    : undefined;
  const ambience = typeof data.ambience === "string" && (AMBIENCES as readonly string[]).includes(data.ambience)
    ? (data.ambience as StageAmbience)
    : undefined;
  const manifest: StageManifest = {
    version: isNum(data.version) ? data.version : 0,
    floorColor: data.floorColor,
    layers,
    walkers,
  };
  if (typeof data.stage === "string") manifest.stage = data.stage;
  if (typeof data.name === "string") manifest.name = data.name;
  if (typeof data.shortName === "string") manifest.shortName = data.shortName;
  if (typeof data.subtitle === "string") manifest.subtitle = data.subtitle;
  if (floorStyle) manifest.floorStyle = floorStyle;
  if (ambience) manifest.ambience = ambience;
  if (typeof data.veilColor === "string") manifest.veilColor = data.veilColor;
  if (typeof data.walkerTint === "string") manifest.walkerTint = data.walkerTint;
  if (isFile(data.thumb)) manifest.thumb = data.thumb;
  return manifest;
}

/** Loads a stage's layers and walker strip, every file named by its stage manifest. */
export async function loadStageArt(
  deps: Pick<ClipLoaderDeps, "fetchJson" | "loadImage"> = browserClipDeps(),
  id: StageId = STAGE_ID,
): Promise<StageArt | null> {
  const def = resolveStage(id);
  const dir = `./stages/${def.id}`;
  const m = parseStageManifest(await deps.fetchJson(`${dir}/manifest.json`));
  if (!m) return null;
  const url = (file: string) => artUrl(dir, file, m.version);
  const [layers, strip] = await Promise.all([
    Promise.all(m.layers.map(async (l) => ({ img: await deps.loadImage(url(l.file)), factor: l.factor, y: l.y }))),
    m.walkers ? deps.loadImage(url(m.walkers.file)).catch(() => null) : Promise.resolve(null),
  ]);
  const mid = m.layers.find((l) => l.factor > 0.5) ?? m.layers[m.layers.length - 1]!;
  return {
    id: def.id,
    name: m.shortName ?? def.name,
    layers,
    floorColor: m.floorColor || def.floorColor,
    floorStyle: m.floorStyle ?? def.floorStyle,
    ambience: m.ambience ?? def.ambience,
    veilColor: m.veilColor ?? def.veilColor,
    walkerTint: m.walkerTint ?? def.walkerTint,
    walkerSeed: def.walkerSeed,
    midWidth: mid.w,
    walkers: m.walkers && strip ? { strip, stand: m.walkers.stand, cast: m.walkers.cast } : null,
  };
}

function activateStageArt(art: StageArt): Stage {
  const castSize = art.walkers?.cast.length ?? 0;
  stage = {
    ...art,
    dimmed: null,
    walkerState: castSize ? createWalkers(art.walkerSeed, WALKER_COUNT, art.midWidth, castSize) : null,
  };
  loadingId = null;
  loadingPromise = null;
  lastInfo = { id: art.id, name: art.name, loaded: true, cameraX: 0, layerOffsets: [], walkers: [] };
  return stage;
}

/** Installs preloaded stage art so frame 1 of a fight renders without a fallback flash. */
export function setActiveStageArt(art: StageArt | null): void {
  if (!art) {
    stage = null;
    loadingId = null;
    loadingPromise = null;
    return;
  }
  if (stage && stage.id === art.id && stage.layers === art.layers) return;
  activateStageArt(art);
}

/** Deduplicated browser loader: shares one in-flight request between preloading and drawStage. */
export function preloadStageArt(id: StageId): Promise<StageArt | null> {
  if (stage && stage.id === id) return Promise.resolve(stage);
  if (loadingId === id && loadingPromise) return loadingPromise;
  loadingId = id;
  const p = loadStageArt(browserClipDeps(), id)
    .then((art) => {
      if (art && loadingId === id) activateStageArt(art);
      else if (loadingId === id) {
        loadingId = null;
        loadingPromise = null;
      }
      return art;
    })
    .catch((err: unknown) => {
      console.warn(String(err));
      if (loadingId === id) {
        loadingId = null;
        loadingPromise = null;
      }
      return null;
    });
  loadingPromise = p;
  return p;
}

/** Lets walkers react: on a K.O. they stop and watch for 100 frames; on dramatic hype moments (guard break, wall bounce) they glance briefly. */
export function stageReact(kind: "ko" | "hype", xSubpx: number): void {
  const frames = kind === "ko" ? 100 : 36;
  if (!pendingReaction || frames >= pendingReaction.frames) {
    pendingReaction = { xSubpx, frames };
  }
}

/** The walker strip darkened once (made on first draw), so background people sit behind the fighters in depth. */
function dimmedStrip(s: Stage, strip: AtlasImage): HTMLCanvasElement {
  if (!s.dimmed) {
    const c = document.createElement("canvas");
    c.width = strip.width;
    c.height = strip.height;
    const g = c.getContext("2d")!;
    g.drawImage(strip, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = s.walkerTint;
    g.fillRect(0, 0, c.width, c.height);
    s.dimmed = c;
  }
  return s.dimmed;
}

/** Resolves a walker's cast index, stepping past any slug in `activeFighters` so fighters never appear in the background; returns -1 if every cast member is excluded. */
export function resolveWalkerCastIndex(
  who: number,
  cast: readonly { slug: string }[],
  activeFighters?: readonly string[],
): number {
  const n = cast.length;
  if (n === 0) return -1;
  const base = ((who % n) + n) % n;
  if (!activeFighters || activeFighters.length === 0) return base;
  for (let offset = 0; offset < n; offset++) {
    const idx = (base + offset) % n;
    if (!activeFighters.includes(cast[idx]!.slug)) return idx;
  }
  return -1;
}

function drawWalkers(ctx: CanvasRenderingContext2D, camera: Camera, mid: Layer, activeFighters?: readonly string[]): void {
  const s = stage!;
  const art = s.walkers;
  if (!s.walkerState || !art) return;
  const reaction = pendingReaction;
  pendingReaction = null;
  const ko = reaction === null ? null : (reaction.xSubpx / SUBPX) * mid.factor;
  stepWalkers(s.walkerState, art.cast.length, ko, reaction?.frames ?? 100);
  const offset = Math.round(camera.x * mid.factor);
  const sheet = dimmedStrip(s, art.strip);
  lastInfo.walkers = [];
  for (const w of s.walkerState.walkers) {
    if (w.wait > 0) continue;
    const castIdx = resolveWalkerCastIndex(w.who, art.cast, activeFighters);
    if (castIdx < 0) continue;
    const feetX = Math.round(w.x) - offset;
    lastInfo.walkers.push({ screenX: feetX, onScreen: feetX > -20 && feetX < VIEW_WIDTH + 20, watching: w.watching > 0 });
    const frames = art.cast[castIdx]!.frames;
    const walking = w.watching === 0;
    // Walking cycles the four frames; watching a K.O. or hype beat shows the standing frame.
    const fr = frames[walking ? Math.floor(w.steps / 9) % frames.length : Math.min(art.stand, frames.length - 1)]!;
    const faceRight = (walking ? w.dir : w.watchDir) === 1;
    const sy = WALKER_FLOOR - camera.y;
    ctx.save();
    ctx.translate(feetX, sy);
    if (!faceRight) ctx.scale(-1, 1); // the strip's frames face right
    ctx.drawImage(sheet, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h);
    ctx.restore();
  }
}

// --- Per-stage ambient life (render-time only, calm under reducedEffects) ----

function hash32(i: number): number {
  return Math.imul(i + 1, 2654435761) >>> 0;
}

function drawFarAmbience(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  far: Layer,
  ambience: StageAmbience,
  reduced: boolean,
): void {
  const offset = Math.round(camera.x * far.factor);
  switch (ambience) {
    case "office": {
      // Lit skyline windows blinking softly in the distance.
      for (let i = 0; i < 26; i++) {
        const seed = hash32(i);
        const x = (seed % 860) - offset;
        if (x < -2 || x > VIEW_WIDTH + 2) continue;
        const y = 120 + ((seed >>> 10) % 110);
        const period = 90 + ((seed >>> 4) % 200);
        if (reduced ? (seed & 3) !== 0 : (frame + (seed % period)) % period < period * 0.55) {
          ctx.fillStyle = (seed & 1) === 0 ? "rgba(255, 214, 140, 0.85)" : "rgba(255, 240, 200, 0.7)";
          ctx.fillRect(x, y - camera.y, 1, 1);
        }
      }
      break;
    }
    case "rooftop": {
      // Distant skyline window glints + red aviation beacons atop the high towers.
      for (let i = 0; i < 18; i++) {
        const seed = hash32(i + 101);
        const x = (seed % 850) - offset;
        if (x < -2 || x > VIEW_WIDTH + 2) continue;
        const y = 158 + ((seed >>> 9) % 88);
        const period = 110 + ((seed >>> 4) % 180);
        if (reduced ? (seed & 1) === 0 : (frame + (seed % period)) % period < period * 0.6) {
          ctx.fillStyle = "rgba(255, 214, 152, 0.75)";
          ctx.fillRect(x, y - camera.y, 1, 1);
        }
      }
      for (const bx of [190, 468, 720]) {
        const sx = bx - offset;
        if (sx < -4 || sx > VIEW_WIDTH + 4) continue;
        const on = reduced || Math.floor((frame + bx) / 48) % 2 === 0;
        if (on) {
          ctx.fillStyle = "rgba(255, 92, 92, 0.9)";
          ctx.fillRect(sx, 118 - camera.y, 2, 2);
        }
      }
      break;
    }
    case "server": {
      // Subtle cyan telemetry heartbeat pips on the recessed observation wall panels.
      for (let i = 0; i < 20; i++) {
        const seed = hash32(i + 207);
        const x = 40 + (seed % 780) - offset;
        if (x < -4 || x > VIEW_WIDTH + 4) continue;
        const y = 84 + ((seed >>> 8) % 136);
        const on = reduced ? (seed & 1) === 0 : ((frame + (seed % 80)) % 80) < 44;
        if (on) {
          ctx.fillStyle = (seed & 2) === 0 ? "rgba(76, 232, 255, 0.6)" : "rgba(155, 116, 255, 0.55)";
          ctx.fillRect(x, y - camera.y, 2, 1);
        }
      }
      break;
    }
    case "lounge": {
      // Gentle sunlit dust motes floating across the warm brick arches.
      if (reduced) break;
      ctx.fillStyle = "rgba(255, 232, 180, 0.45)";
      for (let i = 0; i < 16; i++) {
        const seed = hash32(i + 313);
        const baseX = (seed % 820) + Math.sin((frame + seed) * 0.015) * 6;
        const x = Math.round(baseX) - offset;
        const y = 60 + (((seed >>> 8) + Math.floor(frame * 0.12)) % 180);
        if (x >= 0 && x < VIEW_WIDTH) ctx.fillRect(x, y - camera.y, 1, 1);
      }
      break;
    }
    case "metro": {
      // Distant rainy city neon reflections + slanted pixel drizzle in the far distance.
      for (let i = 0; i < 20; i++) {
        const seed = hash32(i + 419);
        const x = (seed % 850) - offset;
        if (x < -4 || x > VIEW_WIDTH + 4) continue;
        const y = 116 + ((seed >>> 10) % 124);
        const on = reduced ? (seed & 1) === 0 : ((frame + (seed % 140)) % 140) < 105;
        if (on) {
          ctx.fillStyle = (seed & 3) === 0 ? "rgba(94, 234, 212, 0.72)" : (seed & 3) === 1 ? "rgba(255, 122, 152, 0.65)" : "rgba(255, 206, 118, 0.65)";
          ctx.fillRect(x, y - camera.y, 2, 1);
        }
      }
      if (!reduced) {
        // Subtle passing headlight glow across the lower rail tracks every ~6 seconds.
        const cycle = frame % 360;
        if (cycle < 72) {
          const tx = Math.round(-60 + (cycle / 72) * (VIEW_WIDTH + 140));
          ctx.fillStyle = "rgba(255, 236, 178, 0.16)";
          ctx.fillRect(tx - 32, 242 - camera.y, 64, 18);
          ctx.fillStyle = "rgba(255, 248, 214, 0.5)";
          ctx.fillRect(tx, 248 - camera.y, 8, 3);
        }
        // Soft distant rain streaks behind the canopy.
        ctx.fillStyle = "rgba(170, 216, 245, 0.22)";
        for (let i = 0; i < 36; i++) {
          const seed = hash32(i + 503);
          const rx = ((seed + frame * 2) % (VIEW_WIDTH + 40)) - 20;
          const ry = ((seed >>> 9) + frame * 7) % (FLOOR_Y_PX - 12);
          ctx.fillRect(rx, ry - camera.y, 1, 6);
        }
      }
      break;
    }
    case "plaza": {
      // Soft golden afternoon light motes drifting across the sunlit headquarters facade.
      if (reduced) break;
      ctx.fillStyle = "rgba(255, 242, 198, 0.48)";
      for (let i = 0; i < 14; i++) {
        const seed = hash32(i + 607);
        const x = Math.round(((seed % 840) + frame * 0.14) % 840) - offset;
        const y = 76 + ((seed >>> 9) % 148) + Math.round(Math.sin((frame + i * 19) * 0.04) * 3);
        if (x >= 0 && x < VIEW_WIDTH) ctx.fillRect(x, y - camera.y, 1, 1);
      }
      break;
    }
  }
}

function drawMidAmbience(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  mid: Layer,
  ambience: StageAmbience,
  reduced: boolean,
): void {
  const offset = Math.round(camera.x * mid.factor);
  switch (ambience) {
    case "office": {
      // Subtle monitor activity dots on the office desks.
      for (let i = 0; i < 14; i++) {
        const seed = hash32(i + 701);
        const x = 64 + (seed % 960) - offset;
        if (x < -4 || x > VIEW_WIDTH + 4) continue;
        const y = 212 + ((seed >>> 8) % 34);
        const on = reduced ? (seed & 1) === 0 : ((frame + (seed % 70)) % 70) < 42;
        if (on) {
          ctx.fillStyle = (seed & 2) === 0 ? "rgba(130, 218, 255, 0.45)" : "rgba(255, 224, 168, 0.4)";
          ctx.fillRect(x, y - camera.y, 3, 1);
        }
      }
      break;
    }
    case "rooftop": {
      // Warm festoon string-light bulbs twinkling along the pergola line.
      for (let i = 0; i < 18; i++) {
        const bx = 42 + i * 58 - offset;
        if (bx < -6 || bx > VIEW_WIDTH + 6) continue;
        const sag = Math.round(Math.sin((i % 3) * 1.1) * 5);
        const by = 82 + sag - camera.y;
        const glow = reduced ? 0.55 : 0.45 + 0.35 * Math.sin(frame * 0.05 + i * 1.3);
        ctx.fillStyle = `rgba(255, 212, 130, ${glow.toFixed(2)})`;
        ctx.fillRect(bx, by, 2, 2);
      }
      break;
    }
    case "server": {
      // Crisp blinking GPU/server rack LED clusters aligned to mid-layer parallax.
      for (let i = 0; i < 36; i++) {
        const seed = hash32(i + 811);
        const x = 36 + (seed % 1016) - offset;
        if (x < -2 || x > VIEW_WIDTH + 2) continue;
        const y = 136 + ((seed >>> 8) % 154);
        const period = 24 + ((seed >>> 4) % 90);
        const on = reduced ? (seed & 3) !== 0 : ((frame + (seed % period)) % period) < period * 0.52;
        if (!on) continue;
        const palette = seed % 5;
        ctx.fillStyle = palette === 0
          ? "rgba(76, 232, 255, 0.9)"
          : palette === 1
            ? "rgba(82, 255, 168, 0.85)"
            : palette === 2
              ? "rgba(255, 96, 184, 0.8)"
              : "rgba(140, 224, 255, 0.72)";
        ctx.fillRect(x, y - camera.y, 2, 1);
      }
      break;
    }
    case "lounge": {
      // Rising wispy espresso steam curls near the center bar counter.
      if (reduced) break;
      for (const anchor of [410, 540, 668]) {
        const sx = anchor - offset;
        if (sx < -16 || sx > VIEW_WIDTH + 16) continue;
        for (let p = 0; p < 3; p++) {
          const life = (frame + p * 22 + anchor) % 66;
          const t = life / 66;
          const x = sx + Math.round(Math.sin(t * 5 + p) * 3);
          const y = Math.round(224 - t * 30) - camera.y;
          const alpha = (1 - t) * 0.34;
          ctx.fillStyle = `rgba(255, 245, 230, ${alpha.toFixed(2)})`;
          ctx.fillRect(x, y, 2, 2);
        }
      }
      break;
    }
    case "metro": {
      // Foreground light rain glint near the station canopy edges.
      if (reduced) break;
      ctx.fillStyle = "rgba(186, 236, 255, 0.18)";
      for (let i = 0; i < 18; i++) {
        const seed = hash32(i + 907);
        const rx = ((seed + frame * 3) % (VIEW_WIDTH + 32)) - 16;
        const ry = 88 + (((seed >>> 8) + frame * 9) % (FLOOR_Y_PX - 92));
        ctx.fillRect(rx, ry - camera.y, 1, 8);
      }
      break;
    }
    case "plaza": {
      // Shimmering center fountain water droplets + gently drifting golden/cardinal leaves.
      const fx = 544 - offset;
      if (fx > -64 && fx < VIEW_WIDTH + 64) {
        for (let i = 0; i < 10; i++) {
          const phase = reduced ? i * 0.1 : ((frame * 0.03 + i * 0.17) % 1);
          const x = fx + Math.round((i - 4.5) * 9);
          const y = Math.round(256 - Math.sin(phase * Math.PI) * 18) - camera.y;
          ctx.fillStyle = "rgba(218, 244, 255, 0.58)";
          ctx.fillRect(x, y, 2, 1);
        }
      }
      if (!reduced) {
        for (let i = 0; i < 8; i++) {
          const seed = hash32(i + 971);
          const lx = ((seed + Math.floor(frame * 0.6)) % 1088) - offset;
          const ly = 96 + (((seed >>> 8) + Math.floor(frame * 0.35)) % 204);
          if (lx >= -4 && lx < VIEW_WIDTH + 4) {
            ctx.fillStyle = (seed & 1) === 0 ? "rgba(255, 204, 96, 0.72)" : "rgba(232, 92, 84, 0.72)";
            ctx.fillRect(lx, ly - camera.y, 2, 1);
          }
        }
      }
      break;
    }
  }
}

// --- Per-stage floor materials -----------------------------------------------

function drawFloor(ctx: CanvasRenderingContext2D, camera: Camera, color: string, style: FloorStyle): void {
  const y = FLOOR_Y_PX - camera.y;
  const h = VIEW_HEIGHT - y + 8;
  ctx.fillStyle = color;
  ctx.fillRect(0, y, VIEW_WIDTH, h);

  switch (style) {
    case "wood": {
      // Polished office boards: warm reflection near edge, 64px vertical seams, horizontal plank seams.
      ctx.fillStyle = "rgba(255, 196, 140, 0.18)";
      ctx.fillRect(0, y, VIEW_WIDTH, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
      const first = Math.floor(camera.x / 64) * 64;
      for (let x = first; x <= camera.x + VIEW_WIDTH + 64; x += 64) ctx.fillRect(x - camera.x, y + 1, 1, h);
      ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
      ctx.fillRect(0, y + 14, VIEW_WIDTH, 1);
      ctx.fillRect(0, y + 28, VIEW_WIDTH, 1);
      break;
    }
    case "slate": {
      // Rooftop terrace pavers: golden-hour top rim, staggered stone slabs.
      ctx.fillStyle = "rgba(255, 184, 128, 0.32)";
      ctx.fillRect(0, y, VIEW_WIDTH, 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.26)";
      ctx.fillRect(0, y + 15, VIEW_WIDTH, 1);
      ctx.fillRect(0, y + 31, VIEW_WIDTH, 1);
      const first = Math.floor(camera.x / 48) * 48;
      for (let x = first; x <= camera.x + VIEW_WIDTH + 48; x += 48) {
        const sx = x - camera.x;
        ctx.fillRect(sx, y + 2, 1, 13);
        ctx.fillRect(sx + 24, y + 16, 1, 15);
        ctx.fillRect(sx, y + 32, 1, Math.max(0, h - 32));
      }
      break;
    }
    case "grid": {
      // Server vault raised datacenter floor: crisp cyan LED perimeter + 32px perforated steel tiles.
      ctx.fillStyle = "rgba(76, 232, 255, 0.45)";
      ctx.fillRect(0, y, VIEW_WIDTH, 1);
      ctx.fillStyle = "rgba(76, 232, 255, 0.12)";
      ctx.fillRect(0, y + 1, VIEW_WIDTH, 2);
      ctx.fillStyle = "rgba(6, 12, 22, 0.42)";
      const first = Math.floor(camera.x / 32) * 32;
      for (let x = first; x <= camera.x + VIEW_WIDTH + 32; x += 32) {
        const sx = x - camera.x;
        ctx.fillRect(sx, y + 1, 1, h);
        // Perforated vent pips inside alternate tiles.
        if (((x / 32) & 1) === 0) {
          ctx.fillRect(sx + 8, y + 7, 2, 1);
          ctx.fillRect(sx + 18, y + 7, 2, 1);
          ctx.fillRect(sx + 8, y + 21, 2, 1);
          ctx.fillRect(sx + 18, y + 21, 2, 1);
        }
      }
      ctx.fillStyle = "rgba(76, 232, 255, 0.14)";
      ctx.fillRect(0, y + 14, VIEW_WIDTH, 1);
      ctx.fillRect(0, y + 28, VIEW_WIDTH, 1);
      break;
    }
    case "cafe": {
      // Espresso lounge warm alternating parquet/terracotta tiles + sunlit sheen.
      ctx.fillStyle = "rgba(255, 222, 174, 0.28)";
      ctx.fillRect(0, y, VIEW_WIDTH, 1);
      const tile = 40;
      const first = Math.floor(camera.x / tile) * tile;
      for (let x = first; x <= camera.x + VIEW_WIDTH + tile; x += tile) {
        const sx = x - camera.x;
        const odd = Math.abs(Math.floor(x / tile)) % 2 === 1;
        ctx.fillStyle = odd ? "rgba(0, 0, 0, 0.14)" : "rgba(255, 210, 160, 0.06)";
        ctx.fillRect(sx, y + 1, tile, 15);
        ctx.fillStyle = odd ? "rgba(255, 210, 160, 0.06)" : "rgba(0, 0, 0, 0.14)";
        ctx.fillRect(sx, y + 16, tile, 16);
      }
      ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
      ctx.fillRect(0, y + 16, VIEW_WIDTH, 1);
      ctx.fillRect(0, y + 32, VIEW_WIDTH, 1);
      break;
    }
    case "platform": {
      // Metro platform: crisp yellow tactile safety edge, wet concrete expansion joints, faint neon puddles.
      ctx.fillStyle = "#d9ae44";
      ctx.fillRect(0, y, VIEW_WIDTH, 4);
      ctx.fillStyle = "rgba(255, 240, 170, 0.45)";
      ctx.fillRect(0, y, VIEW_WIDTH, 1);
      ctx.fillStyle = "rgba(78, 56, 16, 0.45)";
      const dotStart = Math.floor(camera.x / 8) * 8;
      for (let x = dotStart; x <= camera.x + VIEW_WIDTH + 8; x += 8) {
        ctx.fillRect(x - camera.x + 2, y + 2, 2, 1);
      }
      const first = Math.floor(camera.x / 72) * 72;
      for (let x = first; x <= camera.x + VIEW_WIDTH + 72; x += 72) {
        const sx = x - camera.x;
        ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
        ctx.fillRect(sx, y + 4, 1, h);
        // Subtle damp neon puddle glint on every other concrete slab.
        if (Math.abs(Math.floor(x / 72)) % 2 === 0) {
          ctx.fillStyle = "rgba(94, 234, 212, 0.14)";
          ctx.fillRect(sx + 16, y + 14, 28, 3);
        } else {
          ctx.fillStyle = "rgba(255, 118, 150, 0.11)";
          ctx.fillRect(sx + 20, y + 24, 22, 2);
        }
      }
      ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
      ctx.fillRect(0, y + 20, VIEW_WIDTH, 1);
      break;
    }
    case "plaza": {
      // Cardinal plaza courtyard: sunlit limestone flagstones with a crisp cardinal-gold accent strip.
      ctx.fillStyle = "rgba(255, 238, 198, 0.34)";
      ctx.fillRect(0, y, VIEW_WIDTH, 2);
      ctx.fillStyle = "rgba(210, 88, 78, 0.35)";
      ctx.fillRect(0, y + 4, VIEW_WIDTH, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
      ctx.fillRect(0, y + 17, VIEW_WIDTH, 1);
      ctx.fillRect(0, y + 32, VIEW_WIDTH, 1);
      const first = Math.floor(camera.x / 56) * 56;
      for (let x = first; x <= camera.x + VIEW_WIDTH + 56; x += 56) {
        const sx = x - camera.x;
        ctx.fillRect(sx, y + 5, 1, 12);
        ctx.fillRect(sx + 28, y + 18, 1, 14);
      }
      break;
    }
  }
}

function drawFallback(ctx: CanvasRenderingContext2D, camera: Camera): void {
  if (sky === null || skyCtx !== ctx) {
    sky = ctx.createLinearGradient(0, 0, 0, FLOOR_Y_PX);
    sky.addColorStop(0, "#1b2a4a");
    sky.addColorStop(0.6, "#3d5a8a");
    sky.addColorStop(1, "#9fb8d8");
    skyCtx = ctx;
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_WIDTH, FLOOR_Y_PX);
  ctx.fillStyle = "#3a3346";
  ctx.fillRect(0, FLOOR_Y_PX, VIEW_WIDTH, VIEW_HEIGHT - FLOOR_Y_PX);
  ctx.fillStyle = "#e8e0c8";
  ctx.fillRect(0, FLOOR_Y_PX, VIEW_WIDTH, 1);
  ctx.fillStyle = "#5c5470";
  const first = Math.ceil(camera.x / MARKER_SPACING) * MARKER_SPACING;
  for (let x = first; x <= camera.x + VIEW_WIDTH; x += MARKER_SPACING) {
    const sx = x - camera.x;
    const tall = x === STAGE_WIDTH_PX / 2;
    ctx.fillRect(sx, FLOOR_Y_PX + 2, 1, tall ? 12 : 6);
  }
}

export function drawStage(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  activeFighters?: readonly string[],
  options?: StageDrawOptions,
): void {
  frame += 1;
  if (options?.art) setActiveStageArt(options.art);
  const wantedId = options?.art?.id ?? options?.stageId ?? STAGE_ID;
  if (!stage || stage.id !== wantedId) {
    if (loadingId !== wantedId && typeof document !== "undefined") {
      void preloadStageArt(wantedId);
    }
    const def = resolveStage(wantedId);
    lastInfo = { id: def.id, name: def.name, loaded: false, cameraX: camera.x, layerOffsets: [], walkers: [] };
    drawFallback(ctx, camera);
    return;
  }
  const reduced = options?.reducedEffects === true;
  const [far, ...rest] = stage.layers;
  lastInfo = {
    id: stage.id,
    name: stage.name,
    loaded: true,
    cameraX: camera.x,
    layerOffsets: [...stage.layers.map((l) => Math.round(camera.x * l.factor)), camera.x],
    walkers: lastInfo.walkers,
  };
  if (far) {
    ctx.drawImage(far.img, -Math.round(camera.x * far.factor), far.y - camera.y);
    drawFarAmbience(ctx, camera, far, stage.ambience, reduced);
  }
  const mid = rest[rest.length - 1];
  if (mid) {
    for (const l of rest) ctx.drawImage(l.img, -Math.round(camera.x * l.factor), l.y - camera.y);
    drawMidAmbience(ctx, camera, mid, stage.ambience, reduced);
    // In front of the furniture (behind it they were hidden by desks and monitors), darkened and behind the fighters.
    drawWalkers(ctx, camera, mid, activeFighters);
  }
  // Subtle grounding contact shadow right along the floor horizon, then the stage's readability veil.
  ctx.fillStyle = "rgba(8, 6, 18, 0.2)";
  ctx.fillRect(0, FLOOR_Y_PX - 6 - camera.y, VIEW_WIDTH, 6);
  ctx.fillStyle = stage.veilColor;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  drawFloor(ctx, camera, stage.floorColor, stage.floorStyle);
}
