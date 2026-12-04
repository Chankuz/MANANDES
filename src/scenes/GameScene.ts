import Phaser from 'phaser';
import { loadContentPack } from '../content';
import { checkAction, DIR_VEC, engine, IllegalActionError, pathTo } from '../core';
import type { Action, ContentPack, Dir, GameEvent, GameState, Vec2 } from '../core/types';
import { drawPathArrow, intentPath } from '../render/intents';
import {
  centeredOrigin,
  drawGrid,
  drawMarker,
  drawTileHighlight,
  MARKER_COLORS,
  MARKER_ORDER,
  markerKindOf,
  tileAtPixel,
  tilesWithin,
} from '../render/tiles';
import { Hud } from '../ui/Hud';
import { t } from '../ui/text';
import { LOADOUT_SLOTS, TOOL_COLOR, ToolBar } from '../ui/ToolBar';

const STEP_MS = 90;

const KEY_DIRS: Record<string, Dir> = { KeyW: 'N', KeyD: 'E', KeyS: 'S', KeyA: 'W' };
const KEY_SLOTS: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2 };

type MovedEvent = Extract<GameEvent, { kind: 'moved' }>;

/** `?seed=123` pins the first heist (handy for bug reports); otherwise any seed will do. */
function initialSeed(): number {
  const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'));
  return Number.isInteger(fromUrl) && fromUrl > 0 ? fromUrl : Date.now() % 100_000;
}

/** Placeholder until the loadout screen exists: the Tier 0 tools in pack order, repeated to fill 3 slots. */
function defaultLoadout(pack: ContentPack): string[] {
  const ids = pack.tools.filter((t) => t.tier === 0).map((t) => t.id);
  return Array.from({ length: LOADOUT_SLOTS }, (_, i) => ids[i % ids.length]!);
}

const samePos = (a: Vec2 | null, b: Vec2 | null): boolean => !!a && !!b && a.x === b.x && a.y === b.y;

/** Renders the heist from engine state and turns input into engine actions. No rules live here. */
export class GameScene extends Phaser.Scene {
  private pack!: ContentPack;
  private state!: GameState;
  private origin: Vec2 = { x: 0, y: 0 };
  private gridGfx!: Phaser.GameObjects.Graphics;
  private overlayGfx!: Phaser.GameObjects.Graphics;
  private entityGfx!: Phaser.GameObjects.Graphics;
  private hud!: Hud;
  private toolBar!: ToolBar;
  /** Where each entity is drawn (tile coords); differs from state only while tweening. */
  private readonly display = new Map<string, Vec2>();
  private hoverTile: Vec2 | null = null;
  private hoverPath: Vec2[] | null = null;
  /** Loadout slot armed for targeting, or null when clicks move. */
  private selectedSlot: number | null = null;
  private animating = false;

  constructor() {
    super('Game');
  }

  create(): void {
    this.pack = loadContentPack();
    this.gridGfx = this.add.graphics();
    this.overlayGfx = this.add.graphics();
    this.entityGfx = this.add.graphics();
    this.hud = new Hud(this, this.pack);
    this.toolBar = new ToolBar(this, (slot) => this.selectSlot(slot));

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onHover(p));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onClick(p));
    this.input.keyboard?.on('keydown', (ev: KeyboardEvent) => this.onKey(ev));

    if (import.meta.env.DEV) {
      // Dev-only read access for manual debugging and browser checks.
      (window as Window & { __btb?: unknown }).__btb = { state: () => this.state };
    }

    this.startHeist(initialSeed());
  }

  override update(): void {
    if (this.animating) this.drawEntities();
  }

  private startHeist(seed: number): void {
    this.tweens.killAll();
    this.animating = false;
    this.selectedSlot = null;
    this.state = engine.newHeist(this.pack, {
      seed,
      districtId: 'branch',
      loadout: defaultLoadout(this.pack),
      countermeasures: [],
    });
    this.origin = centeredOrigin(this.state.grid, this.scale.width, this.scale.height);
    this.gridGfx.clear();
    drawGrid(this.gridGfx, this.state.grid, this.origin);
    this.display.clear();
    this.finishAnimation();
  }

  // ─── Input ────────────────────────────────────────────────────────────────

  private onKey(ev: KeyboardEvent): void {
    if (ev.code === 'KeyR') {
      this.startHeist(this.state.seed + 1);
      return;
    }
    if (ev.code === 'Space') {
      ev.preventDefault();
      this.act({ kind: 'endTurn' });
      return;
    }
    if (ev.code === 'Escape') {
      this.selectSlot(null);
      return;
    }
    const slot = KEY_SLOTS[ev.code];
    if (slot !== undefined) {
      this.selectSlot(slot);
      return;
    }
    const dir = KEY_DIRS[ev.code];
    const player = this.state.entities[this.state.player.entityId];
    if (!dir || !player) return;
    const v = DIR_VEC[dir];
    this.act({ kind: 'move', path: [{ x: player.pos.x + v.x, y: player.pos.y + v.y }] });
  }

  /** Pressing the armed slot again (or Esc) disarms it. */
  private selectSlot(slot: number | null): void {
    this.selectedSlot = slot === this.selectedSlot ? null : slot;
    this.refreshHoverPath();
    this.toolBar.update(this.state, this.pack, this.selectedSlot);
    this.drawOverlay();
  }

  private onHover(p: Phaser.Input.Pointer): void {
    const tile = tileAtPixel(p.worldX, p.worldY, this.origin);
    if (samePos(this.hoverTile, tile)) return;
    this.hoverTile = tile;
    this.refreshHoverPath();
    this.drawOverlay();
  }

  private onClick(p: Phaser.Input.Pointer): void {
    if (this.animating) return;
    const tile = tileAtPixel(p.worldX, p.worldY, this.origin);
    const { width, height } = this.state.grid;
    if (tile.x < 0 || tile.y < 0 || tile.x >= width || tile.y >= height) return;

    if (this.selectedSlot !== null) {
      if (this.act({ kind: 'useTool', slot: this.selectedSlot, target: tile })) this.selectSlot(null);
      return;
    }

    const player = this.state.entities[this.state.player.entityId];
    if (player && samePos(player.pos, tile)) return;
    const path = pathTo(this.state, tile);
    if (path) this.act({ kind: 'move', path });
    else if (this.state.phase === 'player') {
      this.hud.toast(t(this.pack, this.state.player.movesLeft === 0 ? 'ui.toastNoMoves' : 'ui.toastUnreachable'));
    }
  }

  private refreshHoverPath(): void {
    const ok = this.hoverTile && !this.animating && this.selectedSlot === null && this.state.phase === 'player';
    this.hoverPath = ok ? pathTo(this.state, this.hoverTile!) : null;
  }

  // ─── Engine ───────────────────────────────────────────────────────────────

  /** Sends an action to the engine; returns false (and shows the reason) if it was rejected. */
  private act(action: Action): boolean {
    if (this.animating) return false;
    let events: GameEvent[];
    try {
      ({ state: this.state, events } = engine.step(this.state, action, this.pack));
    } catch (err) {
      if (!(err instanceof IllegalActionError)) throw err;
      this.hud.toast(checkAction(this.state, action, this.pack) ?? err.message);
      return false;
    }
    this.animate(events);
    return true;
  }

  /** Plays `moved` events one step at a time, then snaps everything to the new state. */
  private animate(events: GameEvent[]): void {
    for (const id of this.display.keys()) if (!this.state.entities[id]) this.display.delete(id);
    const moves = events.filter((e): e is MovedEvent => e.kind === 'moved' && this.display.has(e.entityId));
    if (moves.length === 0) {
      this.finishAnimation();
      return;
    }
    this.animating = true;
    this.hoverPath = null;
    this.hud.update(this.state);
    this.drawOverlay();
    this.tweens.chain({
      tweens: moves.map((m) => ({ targets: this.display.get(m.entityId), x: m.to.x, y: m.to.y, duration: STEP_MS })),
      onComplete: () => this.finishAnimation(),
    });
  }

  private finishAnimation(): void {
    this.animating = false;
    this.display.clear();
    for (const e of Object.values(this.state.entities)) this.display.set(e.id, { ...e.pos });
    this.refreshHoverPath();
    this.hud.update(this.state);
    this.toolBar.update(this.state, this.pack, this.selectedSlot);
    this.drawOverlay();
    this.drawEntities();
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  /** Tool range or hover path preview, plus every enemy's intent arrow (hidden while pieces move). */
  private drawOverlay(): void {
    const g = this.overlayGfx;
    g.clear();
    for (const p of this.hoverPath ?? []) drawTileHighlight(g, p, this.origin, MARKER_COLORS.player, 0.35);
    if (this.animating) return;
    this.drawToolRange(g);
    for (const e of Object.values(this.state.entities)) {
      const path = e.kind === 'enemy' ? intentPath(e.intent) : null;
      if (path) drawPathArrow(g, e.pos, path, this.origin);
    }
  }

  private drawToolRange(g: Phaser.GameObjects.Graphics): void {
    if (this.selectedSlot === null) return;
    const toolId = this.state.player.loadout[this.selectedSlot]?.toolId;
    const tool = this.pack.tools.find((t) => t.id === toolId);
    const player = this.state.entities[this.state.player.entityId];
    if (!tool || !player) return;
    for (const p of tilesWithin(this.state.grid, player.pos, tool.range)) {
      drawTileHighlight(g, p, this.origin, TOOL_COLOR, samePos(p, this.hoverTile) ? 0.75 : 0.25);
    }
  }

  private drawEntities(): void {
    const g = this.entityGfx;
    g.clear();
    const entities = Object.values(this.state.entities);
    for (const kind of MARKER_ORDER) {
      for (const e of entities) {
        if (markerKindOf(e.kind) !== kind) continue;
        drawMarker(g, { kind, pos: this.display.get(e.id) ?? e.pos }, this.origin);
      }
    }
  }
}
