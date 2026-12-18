// Dedicated Stage Select scene (spec 021): sits between Character Select and
// Versus so players can browse all six Compass arenas with live 2x pixel-art
// previews, location subtitles, flavor tags, and a Random stage option.
import type { CpuLevel } from "../ai/cpu";
import type { Person } from "../data/catalog";
import { STAGES, type StageDef, type StageId } from "../data/stages";
import { BUTTON_DOWN, BUTTON_LEFT, BUTTON_RIGHT, BUTTON_UP } from "../input/bits";
import { text } from "../render/hud";
import { VIEW_HEIGHT, VIEW_WIDTH } from "../render/screen";
import { isCpuMode, type GameMode, type Match, type MenuInput, type Scene, type SceneManager } from "./manager";
import { BACK_BITS, BOTH, CONFIRM_BITS, DIM, drawBackdrop, drawPanel, drawSmooth, GOLD, INK, nav, PLAYER_COLORS, pressed } from "./ui";

export type StageTile = StageDef | "random";

export interface StageSelectDraft {
  readonly mode: GameMode;
  readonly p1: Person;
  readonly p2: Person;
  readonly cpuLevel: CpuLevel | null;
}

const SHORT_LABELS: Readonly<Record<StageId, string>> = {
  office: "OFFICE",
  rooftop: "ROOFTOP",
  "server-vault": "VAULT",
  "espresso-lounge": "LOUNGE",
  "metro-platform": "METRO",
  "cardinal-plaza": "PLAZA",
};

const HERO_W = 320;
const HERO_H = 180;
const HERO_X = Math.round((VIEW_WIDTH - HERO_W) / 2);
const HERO_Y = 44;

const TILE_W = 78;
const TILE_H = 44;
const TILE_GAP = 6;
const STRIP_Y = 248;

export class StageSelectScene implements Scene {
  readonly name = "stageSelect" as const;
  readonly tiles: readonly StageTile[] = [...STAGES, "random"];
  index: number;

  constructor(
    private readonly m: SceneManager,
    readonly draft: StageSelectDraft,
    previous: Match | null = null,
  ) {
    const prevIdx = previous ? STAGES.findIndex((s) => s.id === previous.stageId) : -1;
    this.index = prevIdx >= 0 ? prevIdx : 0;
  }

  get selected(): StageTile {
    return this.tiles[this.index] ?? STAGES[0]!;
  }

  private get players() {
    return isCpuMode(this.draft.mode) ? ([0] as const) : BOTH;
  }

  step(input: MenuInput): void {
    const hooks = this.m.services.hooks;
    const players = this.players;
    if (input.escape || pressed(input, BACK_BITS, players)) {
      hooks.ui?.("back");
      const current = this.selected;
      const prevStage = current === "random" ? STAGES[0]!.id : current.id;
      this.m.toSelect(this.draft.mode, {
        mode: this.draft.mode,
        p1: this.draft.p1,
        p2: this.draft.p2,
        cpuLevel: this.draft.cpuLevel,
        seed: 0,
        stageId: prevStage,
      });
      return;
    }
    if (nav(input, BUTTON_LEFT | BUTTON_UP, players)) {
      this.index = (this.index - 1 + this.tiles.length) % this.tiles.length;
      hooks.ui?.("move");
    } else if (nav(input, BUTTON_RIGHT | BUTTON_DOWN, players)) {
      this.index = (this.index + 1) % this.tiles.length;
      hooks.ui?.("move");
    }
    if (pressed(input, CONFIRM_BITS, players)) {
      hooks.ui?.("confirm");
      const tile = this.selected;
      const stageId: StageId =
        tile === "random"
          ? STAGES[Math.min(STAGES.length - 1, Math.floor(this.m.services.random() * STAGES.length))]!.id
          : tile.id;
      this.m.toVersus({
        mode: this.draft.mode,
        p1: this.draft.p1,
        p2: this.draft.p2,
        cpuLevel: this.draft.cpuLevel,
        seed: this.m.services.newSeed(),
        stageId,
      });
    }
  }

  render(ctx: CanvasRenderingContext2D, frame: number): void {
    drawBackdrop(ctx, frame);
    text(ctx, "SELECT STAGE", VIEW_WIDTH / 2, 8, 16, GOLD, "center");
    this.drawMatchup(ctx);
    this.drawHero(ctx, frame);
    this.drawStrip(ctx, frame);
    text(ctx, this.hint(), VIEW_WIDTH / 2, 322, 8, "#aeaadc", "center");
    const status = this.selected === "random" ? "RANDOM ARENA" : `STAGE ${this.index + 1} OF ${STAGES.length}`;
    text(ctx, status, VIEW_WIDTH / 2, VIEW_HEIGHT - 18, 8, DIM, "center");
  }

  private drawMatchup(ctx: CanvasRenderingContext2D): void {
    const { p1, p2, mode, cpuLevel } = this.draft;
    const p2Tag = isCpuMode(mode) ? ` (${(cpuLevel ?? "normal").toUpperCase()})` : "";
    text(ctx, `${p1.shortName.toUpperCase()}${mode === "watch" ? p2Tag : ""}`, VIEW_WIDTH / 2 - 20, 29, 8, PLAYER_COLORS[0], "right");
    text(ctx, "VS", VIEW_WIDTH / 2, 29, 8, GOLD, "center");
    text(ctx, `${p2.shortName.toUpperCase()}${p2Tag}`, VIEW_WIDTH / 2 + 20, 29, 8, PLAYER_COLORS[1], "left");
  }

  private drawHero(ctx: CanvasRenderingContext2D, frame: number): void {
    const tile = this.selected;
    const isRandom = tile === "random";
    const accent = isRandom ? GOLD : tile.accent;
    drawPanel(ctx, HERO_X, HERO_Y, HERO_W, HERO_H, accent);

    // Subtle animated chevrons flanking the hero preview card.
    const bob = Math.floor(frame / 18) % 2 === 0 ? 0 : 2;
    text(ctx, "<", HERO_X - 18 - bob, HERO_Y + 80, 16, accent, "center");
    text(ctx, ">", HERO_X + HERO_W + 18 + bob, HERO_Y + 80, 16, accent, "center");

    if (isRandom) {
      // Animated multi-arena swatch mosaic + mystery mark.
      const bandW = Math.floor(HERO_W / STAGES.length);
      STAGES.forEach((s, k) => {
        const active = Math.floor(frame / 14) % STAGES.length === k;
        ctx.fillStyle = s.floorColor;
        ctx.fillRect(HERO_X + k * bandW, HERO_Y, k === STAGES.length - 1 ? HERO_W - k * bandW : bandW, HERO_H - 42);
        ctx.fillStyle = active ? s.accent : "rgba(11, 10, 31, 0.52)";
        ctx.globalAlpha = active ? 0.35 : 0.72;
        ctx.fillRect(HERO_X + k * bandW, HERO_Y, k === STAGES.length - 1 ? HERO_W - k * bandW : bandW, HERO_H - 42);
        ctx.globalAlpha = 1;
      });
      const pulse = Math.floor(frame / 12) % 2 === 0;
      text(ctx, "?", HERO_X + HERO_W / 2, HERO_Y + 52, 40, pulse ? GOLD : INK, "center");
      this.drawHeroCaption(ctx, "RANDOM STAGE", "SURPRISE ARENA", GOLD);
      text(ctx, "PICKS ANY OF THE 6 COMPASS ARENAS", VIEW_WIDTH / 2, HERO_Y + HERO_H + 8, 8, "#aeaadc", "center");
      return;
    }

    const thumb = this.m.services.art?.stageThumb?.(tile) ?? null;
    if (thumb) {
      // 160x90 -> 320x180 is an exact 2x integer scale: keep nearest-neighbor pixels crisp.
      const prevSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(thumb, HERO_X, HERO_Y, HERO_W, HERO_H);
      ctx.imageSmoothingEnabled = prevSmooth;
    } else {
      ctx.fillStyle = tile.floorColor;
      ctx.fillRect(HERO_X, HERO_Y, HERO_W, HERO_H);
    }
    this.drawHeroCaption(ctx, tile.name.toUpperCase(), tile.subtitle, tile.accent);
    text(ctx, tile.tagline, VIEW_WIDTH / 2, HERO_Y + HERO_H + 8, 8, "#aeaadc", "center");
  }

  private drawHeroCaption(ctx: CanvasRenderingContext2D, title: string, subtitle: string, accent: string): void {
    const capH = 42;
    const capY = HERO_Y + HERO_H - capH;
    ctx.fillStyle = "rgba(11, 10, 31, 0.84)";
    ctx.fillRect(HERO_X, capY, HERO_W, capH);
    ctx.fillStyle = accent;
    ctx.fillRect(HERO_X, capY, HERO_W, 1);
    text(ctx, title, VIEW_WIDTH / 2, capY + 6, title.length > 18 ? 12 : 16, GOLD, "center");
    text(ctx, subtitle, VIEW_WIDTH / 2, capY + 28, 8, accent, "center");
  }

  private drawStrip(ctx: CanvasRenderingContext2D, frame: number): void {
    const totalW = this.tiles.length * TILE_W + (this.tiles.length - 1) * TILE_GAP;
    const startX = Math.round((VIEW_WIDTH - totalW) / 2);
    const art = this.m.services.art;

    this.tiles.forEach((tile, i) => {
      const selected = i === this.index;
      const x = startX + i * (TILE_W + TILE_GAP);
      const y = selected ? STRIP_Y - 2 : STRIP_Y;
      const accent = tile === "random" ? GOLD : tile.accent;
      const border = selected ? (Math.floor(frame / 10) % 2 === 0 ? GOLD : accent) : "#3e3a80";

      ctx.fillStyle = "#0d0c22";
      ctx.fillRect(x - 2, y - 2, TILE_W + 4, TILE_H + 4);
      ctx.fillStyle = border;
      ctx.fillRect(x - (selected ? 2 : 1), y - (selected ? 2 : 1), TILE_W + (selected ? 4 : 2), TILE_H + (selected ? 4 : 2));
      ctx.fillStyle = tile === "random" ? "#1e1b4b" : tile.floorColor;
      ctx.fillRect(x, y, TILE_W, TILE_H);

      if (tile === "random") {
        text(ctx, "?", x + TILE_W / 2, y + 14, 16, selected ? GOLD : DIM, "center");
      } else {
        const thumb = art?.stageThumb?.(tile) ?? null;
        if (thumb) drawSmooth(ctx, thumb, x, y, TILE_W, TILE_H);
        if (!selected) {
          ctx.fillStyle = "rgba(10, 9, 28, 0.38)";
          ctx.fillRect(x, y, TILE_W, TILE_H);
        }
      }
      const label = tile === "random" ? "RANDOM" : SHORT_LABELS[tile.id];
      text(ctx, label, x + TILE_W / 2, STRIP_Y + TILE_H + 7, 8, selected ? GOLD : DIM, "center");
    });
  }

  hint(): string {
    return this.m.touchHints ? "MOVE: D-PAD   FIGHT: PUNCH   BACK: KICK" : "LEFT / RIGHT: ARENA   PUNCH: FIGHT   KICK: BACK";
  }

  debug(): Record<string, unknown> {
    const under = this.selected === "random" ? "random" : this.selected.id;
    return {
      mode: this.draft.mode,
      index: this.index,
      under,
      stages: this.tiles.map((t) => (t === "random" ? "random" : t.id)),
      hint: this.hint(),
    };
  }

  describe(): string {
    return this.selected === "random" ? "random stage" : this.selected.name;
  }
}
