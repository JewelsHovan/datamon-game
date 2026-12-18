// Stage roster catalog (spec 009, spec 021): metadata for all six Compass
// arenas, shared by the stage renderer, stage select, versus splash, Office
// Cup tour, URL shortcuts, and audio routing. Pure data: no DOM or imports
// from render/scenes so both sim-adjacent helpers and tests can read it cleanly.

export type StageId =
  | "office"
  | "rooftop"
  | "server-vault"
  | "espresso-lounge"
  | "metro-platform"
  | "cardinal-plaza";

export type FloorStyle = "wood" | "slate" | "grid" | "cafe" | "platform" | "plaza";
export type StageAmbience = "office" | "rooftop" | "server" | "lounge" | "metro" | "plaza";
export type StageMusicTrack = "fight" | "fightRooftop" | "fightVault" | "fightLounge";

export interface StageDef {
  readonly id: StageId;
  /** Short display name shown in menus, versus splash, and round intro. */
  readonly name: string;
  /** Full descriptive title matching the stage manifest. */
  readonly fullName: string;
  /** Compact location/mood subtitle. */
  readonly subtitle: string;
  /** Flavor highlights shown on the Stage Select card. */
  readonly tagline: string;
  /** Theme accent color for frames, badges, and floor/UI highlights. */
  readonly accent: string;
  /** Default floor fill (manifest overrides if changed). */
  readonly floorColor: string;
  readonly floorStyle: FloorStyle;
  readonly ambience: StageAmbience;
  /** Atmospheric dimming pass behind the fighters to guarantee silhouette readability. */
  readonly veilColor: string;
  /** Depth tint applied once to the background walkers' sprite strip. */
  readonly walkerTint: string;
  /** Chiptune fight theme paired with this arena's mood. */
  readonly music: StageMusicTrack;
  /** Deterministic render-time seed for background coworkers on this stage. */
  readonly walkerSeed: number;
  /** Pre-composited 160x90 lossless WebP preview for Stage Select. */
  readonly thumbUrl: string;
}

export const DEFAULT_STAGE_ID: StageId = "office";

export const STAGES: readonly StageDef[] = Object.freeze([
  Object.freeze({
    id: "office",
    name: "Open-Plan Office",
    fullName: "Open-plan office at dusk",
    subtitle: "HIGH-FLOOR DUSK",
    tagline: "DUSK SKYLINE / STANDUP DESKS / COFFEE RUN",
    accent: "#b58cff",
    floorColor: "#4a3b3f",
    floorStyle: "wood",
    ambience: "office",
    veilColor: "rgba(16, 12, 40, 0.24)",
    walkerTint: "rgba(24, 18, 48, 0.5)",
    music: "fight",
    walkerSeed: 20261112,
    thumbUrl: "./stages/office/thumb.webp",
  }),
  Object.freeze({
    id: "rooftop",
    name: "Rooftop Terrace",
    fullName: "Rooftop terrace at sunset",
    subtitle: "GOLDEN HOUR SKYLINE",
    tagline: "SUNSET PATIO / STRING LIGHTS / SKYLINE BREEZE",
    accent: "#ff9b54",
    floorColor: "#483a44",
    floorStyle: "slate",
    ambience: "rooftop",
    veilColor: "rgba(26, 14, 34, 0.24)",
    walkerTint: "rgba(38, 20, 42, 0.46)",
    music: "fightRooftop",
    walkerSeed: 20261121,
    thumbUrl: "./stages/rooftop/thumb.webp",
  }),
  Object.freeze({
    id: "server-vault",
    name: "Server Vault",
    fullName: "Neon server vault",
    subtitle: "PROD CLUSTER NIGHT",
    tagline: "GPU RACKS / FIBER TRAYS / ZERO DOWNTIME",
    accent: "#4ce8ff",
    floorColor: "#222c3d",
    floorStyle: "grid",
    ambience: "server",
    veilColor: "rgba(8, 16, 36, 0.14)",
    walkerTint: "rgba(10, 24, 48, 0.52)",
    music: "fightVault",
    walkerSeed: 20261122,
    thumbUrl: "./stages/server-vault/thumb.webp",
  }),
  Object.freeze({
    id: "espresso-lounge",
    name: "Espresso Lounge",
    fullName: "Morning espresso lounge",
    subtitle: "STANDUP CAFE BAR",
    tagline: "MORNING BREW / BRICK ARCHES / PASTRY CASE",
    accent: "#f5b96b",
    floorColor: "#4e382e",
    floorStyle: "cafe",
    ambience: "lounge",
    veilColor: "rgba(26, 16, 14, 0.26)",
    walkerTint: "rgba(38, 24, 18, 0.48)",
    music: "fightLounge",
    walkerSeed: 20261123,
    thumbUrl: "./stages/espresso-lounge/thumb.webp",
  }),
  Object.freeze({
    id: "metro-platform",
    name: "Metro Platform",
    fullName: "Rainy metro platform",
    subtitle: "NIGHT COMMUTE LINE",
    tagline: "RAINY OVERPASS / NEON GLOW / LAST TRAIN",
    accent: "#5eead4",
    floorColor: "#2c3544",
    floorStyle: "platform",
    ambience: "metro",
    veilColor: "rgba(10, 16, 34, 0.18)",
    walkerTint: "rgba(14, 22, 44, 0.5)",
    music: "fightVault",
    walkerSeed: 20261124,
    thumbUrl: "./stages/metro-platform/thumb.webp",
  }),
  Object.freeze({
    id: "cardinal-plaza",
    name: "Cardinal Plaza",
    fullName: "Cardinal plaza courtyard",
    subtitle: "GOLDEN DAY CAMPUS",
    tagline: "FOUNTAIN COURT / LIMESTONE ARCH / AFTERNOON SUN",
    accent: "#ffd166",
    floorColor: "#574a42",
    floorStyle: "plaza",
    ambience: "plaza",
    veilColor: "rgba(20, 18, 36, 0.28)",
    walkerTint: "rgba(34, 26, 40, 0.45)",
    music: "fightRooftop",
    walkerSeed: 20261125,
    thumbUrl: "./stages/cardinal-plaza/thumb.webp",
  }),
]);

export const STAGE_IDS: readonly StageId[] = Object.freeze(STAGES.map((s) => s.id));

const BY_ID: ReadonlyMap<string, StageDef> = new Map(STAGES.map((s) => [s.id, s]));

/** Office Cup progresses across three distinct venues, finishing at sunset on the Rooftop Terrace. */
export const CUP_STAGES: readonly [StageId, StageId, StageId] = Object.freeze([
  "office",
  "server-vault",
  "rooftop",
]);

export function getStage(id: string | null | undefined): StageDef | undefined {
  return id ? BY_ID.get(id) : undefined;
}

export function resolveStage(id: string | null | undefined): StageDef {
  return getStage(id) ?? STAGES[0] as StageDef;
}

export function resolveStageId(id: string | null | undefined): StageId {
  return resolveStage(id).id;
}

export function cupStageForBout(bout: 0 | 1 | 2): StageId {
  return CUP_STAGES[bout];
}
