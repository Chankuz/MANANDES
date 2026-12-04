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
} from '../render/tiles';
import { Hud } from '../ui/Hud';

const STEP_MS = 90;

const KEY_DIRS: Record<string, Dir> = { KeyW: 'N', KeyD: 'E', KeyS: 'S', KeyA: 'W' };

type MovedEvent = Extract<GameEvent, { kind: 'moved' }>;

/** `?seed=123` pins the first heist (handy for bug reports); otherwise any seed will do. */
function initialSeed(): number {
  const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'));
  return Number.isInteger(fromUrl) && fromUrl > 0 ? fromUrl : Date.now() % 100_000;
}

/** Renders the heist from engine state and turns input into engine actions. No rules live here. */
export class GameScene extends Phaser.Scene {
  private pack!: ContentPack;
  private state!: GameState;
  private origin: Vec2 = { x: 0, y: 0 };
  private gridGfx!: Phaser.GameObjects.Graphics;
  private overlayGfx!: Phaser.GameObjects.Graphics;
  private entityGfx!: Phaser.GameObjects.Graphics;
  private hud!: Hud;
  /** Where each entity is drawn (tile coords); differs from state only while tweening. */
  private readonly display = new Map<string, Vec2>();
  private hoverTile: Vec2 | null = null;
  private hoverPath: Vec2[] | null = null;
  private animating = false;

  constructor() {
    super('Game');
  }

  create(): void {
    this.pack = loadContentPack();
    this.gridGfx = this.add.graphics();
    this.overlayGfx = this.add.graphics();
    this.entityGfx = this.add.graphics();
    this.hud = new Hud(this);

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
    this.state = engine.newHeist(this.pack, { seed, districtId: 'branch', loadout: ['chickens'], countermeasures: [] });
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
    const dir = KEY_DIRS[ev.code];
    const player = this.state.entities[this.state.player.entityId];
    if (!dir || !player) return;
    const v = DIR_VEC[dir];
    this.act({ kind: 'move', path: [{ x: player.pos.x + v.x, y: player.pos.y + v.y }] });
  }

  private onHover(p: Phaser.Input.Pointer): void {
    const tile = tileAtPixel(p.worldX, p.worldY, this.origin);
    if (this.hoverTile && this.hoverTile.x === tile.x && this.hoverTile.y === tile.y) return;
    this.hoverTile = tile;
    this.refreshHoverPath();
    this.drawOverlay();
  }

  private onClick(p: Phaser.Input.Pointer): void {
    if (this.animating) return;
    const tile = tileAtPixel(p.worldX, p.worldY, this.origin);
    const { width, height } = this.state.grid;
    const player = this.state.entities[this.state.player.entityId];
    if (tile.x < 0 || tile.y < 0 || tile.x >= width || tile.y >= height) return;
    if (player && player.pos.x === tile.x && player.pos.y === tile.y) return;
    const path = pathTo(this.state, tile);
    if (path) this.act({ kind: 'move', path });
    else if (this.state.phase === 'player') {
      this.hud.toast(this.state.player.movesLeft === 0 ? 'no moves left · SPACE ends the turn' : "can't reach that tile this turn");
    }
  }

  private refreshHoverPath(): void {
    const ok = this.hoverTile && !this.animating && this.state.phase === 'player';
    this.hoverPath = ok ? pathTo(this.state, this.hoverTile!) : null;
  }

  // ─── Engine ───────────────────────────────────────────────────────────────

  private act(action: Action): void {
    if (this.animating) return;
    let events: GameEvent[];
    try {
      ({ state: this.state, events } = engine.step(this.state, action, this.pack));
    } catch (err) {
      if (!(err instanceof IllegalActionError)) throw err;
      this.hud.toast(checkAction(this.state, action, this.pack) ?? err.message);
      return;
    }
    this.animate(events);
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
    this.drawOverlay();
    this.drawEntities();
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  /** Hover path preview + every enemy's intent arrow (hidden while pieces are moving). */
  private drawOverlay(): void {
    const g = this.overlayGfx;
    g.clear();
    for (const p of this.hoverPath ?? []) drawTileHighlight(g, p, this.origin, MARKER_COLORS.player, 0.35);
    if (this.animating) return;
    for (const e of Object.values(this.state.entities)) {
      const path = e.kind === 'enemy' ? intentPath(e.intent) : null;
      if (path) drawPathArrow(g, e.pos, path, this.origin);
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
