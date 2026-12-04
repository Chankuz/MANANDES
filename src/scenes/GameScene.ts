import Phaser from 'phaser';
import { loadContentPack } from '../content';
import { checkAction, DIR_VEC, engine, heistResult, IllegalActionError, pathTo, sightTiles, toolTargets } from '../core';
import { DIRS, type Action, type ContentPack, type Dir, type GameEvent, type GameState, type Vec2 } from '../core/types';
import {
  drawAlarmFrame,
  drawCone,
  drawShown,
  drawTileEffects,
  PLAYER_COLOR,
  shownOf,
  statusGlyph,
  type Shown,
} from '../render/entities';
import { drawPathArrow, drawTurnHint, intentPath } from '../render/intents';
import { centeredOrigin, drawGrid, drawTileHighlight, tileAtPixel, tileCenter } from '../render/tiles';
import { EndPanel } from '../ui/EndPanel';
import { Hud } from '../ui/Hud';
import { t } from '../ui/text';
import { LOADOUT_SLOTS, TOOL_COLOR, ToolBar } from '../ui/ToolBar';

const STEP_MS = 90;
/** Pause after a catch so the flash reads before the push-back. */
const CAUGHT_PAUSE_MS = 280;
/** Pause on 'spotted' and on a camera turn so the change reads before play continues. */
const SPOTTED_PAUSE_MS = 220;
const TURNED_PAUSE_MS = 120;
const FLOAT_MS = 800;

const KEY_DIRS: Record<string, Dir> = { KeyW: 'N', KeyD: 'E', KeyS: 'S', KeyA: 'W' };
const KEY_SLOTS: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2 };

/** `?seed=123` pins the first heist (handy for bug reports); otherwise any seed will do. */
function initialSeed(): number {
  const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'));
  return Number.isInteger(fromUrl) && fromUrl > 0 ? fromUrl : Date.now() % 100_000;
}

/**
 * Placeholder until the loadout screen exists: `?loadout=hayBale,mudBucket,rake` if every id is a
 * known tool, else the Tier 0 tools in pack order, repeated to fill 3 slots.
 */
function defaultLoadout(pack: ContentPack): string[] {
  const fromUrl = new URLSearchParams(window.location.search).get('loadout')?.split(',') ?? [];
  if (fromUrl.length === LOADOUT_SLOTS && fromUrl.every((id) => pack.tools.some((t) => t.id === id))) return fromUrl;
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
  private effectsGfx!: Phaser.GameObjects.Graphics;
  private overlayGfx!: Phaser.GameObjects.Graphics;
  private entityGfx!: Phaser.GameObjects.Graphics;
  private hud!: Hud;
  private toolBar!: ToolBar;
  private endPanel!: EndPanel;
  /**
   * What is drawn: entity id → marker at tile coords (fractional while tweening). During playback it
   * still holds entities the new state already dropped (e.g. picked-up loot) until their 'removed' event.
   */
  private readonly display = new Map<string, Shown>();
  /** Awareness/status glyph over each enemy, by entity id. */
  private readonly glyphs = new Map<string, Phaser.GameObjects.Text>();
  private hoverTile: Vec2 | null = null;
  private hoverPath: Vec2[] | null = null;
  /** Loadout slot armed for targeting, or null when clicks move. */
  private selectedSlot: number | null = null;
  private animating = false;
  /** Floating numbers still on screen; destroyed on restart (killAll stops their own cleanup). */
  private readonly floaters = new Set<Phaser.GameObjects.Text>();
  /** Bumped on restart so callbacks from an abandoned playback do nothing. */
  private playback = 0;

  constructor() {
    super('Game');
  }

  create(): void {
    this.pack = loadContentPack();
    this.gridGfx = this.add.graphics();
    this.effectsGfx = this.add.graphics();
    this.overlayGfx = this.add.graphics();
    this.entityGfx = this.add.graphics();
    this.hud = new Hud(this, this.pack);
    this.toolBar = new ToolBar(this, (slot) => this.selectSlot(slot));
    this.endPanel = new EndPanel(this, this.pack);

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onHover(p));
    this.input.on('gameout', () => {
      this.hoverTile = null;
      this.refreshHoverPath();
      this.drawOverlay();
    });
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
    for (const f of this.floaters) f.destroy();
    this.floaters.clear();
    this.playback++;
    this.animating = false;
    this.selectedSlot = null;
    this.endPanel.hide();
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

  private get isOver(): boolean {
    return this.state.phase === 'won' || this.state.phase === 'lost';
  }

  // ─── Input ────────────────────────────────────────────────────────────────

  private onKey(ev: KeyboardEvent): void {
    if (ev.code === 'KeyR') {
      this.startHeist(this.state.seed + 1);
      return;
    }
    if (this.isOver) return;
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
    const to = { x: player.pos.x + v.x, y: player.pos.y + v.y };
    // walking into a heavy object pushes it; the engine decides whether it can move
    const heavy = this.objectAt(to)?.tags.includes('heavy');
    this.act(heavy ? { kind: 'push', targetId: this.objectAt(to)!.id, dir } : { kind: 'move', path: [to] });
  }

  private objectAt(p: Vec2) {
    return Object.values(this.state.entities).find((e) => e.kind === 'object' && samePos(e.pos, p));
  }

  /** Clicking an object next to the player pushes it away from the player. Returns true if handled. */
  private tryPush(tile: Vec2): boolean {
    const player = this.state.entities[this.state.player.entityId];
    const obj = this.objectAt(tile);
    if (!player || !obj) return false;
    const dir = DIRS.find((d) => samePos({ x: player.pos.x + DIR_VEC[d].x, y: player.pos.y + DIR_VEC[d].y }, tile));
    if (!dir) return false;
    this.act({ kind: 'push', targetId: obj.id, dir });
    return true;
  }

  /** Pressing the armed slot again (or Esc) disarms it. A slot the engine offers no target for won't arm. */
  private selectSlot(slot: number | null): void {
    if (slot !== null && slot !== this.selectedSlot && toolTargets(this.state, slot, this.pack).length === 0) {
      this.hud.toast(this.slotReason(slot));
      return;
    }
    this.selectedSlot = slot === this.selectedSlot ? null : slot;
    this.refreshHoverPath();
    this.updateToolBar();
    this.drawOverlay();
  }

  /**
   * Why a slot has no targets. Slot-level problems (no uses, not implemented, action used) come before
   * target checks in the engine, so they read the same for any target; if two different targets give
   * different reasons, the slot itself is fine and there is just no legal tile in range.
   */
  private slotReason(slot: number): string {
    const player = this.state.entities[this.state.player.entityId];
    const at = (target: Vec2) => checkAction(this.state, { kind: 'useTool', slot, target }, this.pack);
    const own = player ? at(player.pos) : null;
    const far = at({ x: -1000, y: -1000 });
    return own && own === far ? own : t(this.pack, 'ui.toolNoTargets');
  }

  private updateToolBar(): void {
    const usable = this.state.player.loadout.map((_, i) => toolTargets(this.state, i, this.pack).length > 0);
    this.toolBar.update(this.state, this.pack, this.selectedSlot, usable);
  }

  private onHover(p: Phaser.Input.Pointer): void {
    const tile = tileAtPixel(p.worldX, p.worldY, this.origin);
    if (samePos(this.hoverTile, tile)) return;
    this.hoverTile = tile;
    this.refreshHoverPath();
    this.drawOverlay();
  }

  private onClick(p: Phaser.Input.Pointer): void {
    if (this.animating || this.isOver) return;
    const tile = tileAtPixel(p.worldX, p.worldY, this.origin);
    const { width, height } = this.state.grid;
    if (tile.x < 0 || tile.y < 0 || tile.x >= width || tile.y >= height) return;

    if (this.selectedSlot !== null) {
      if (this.act({ kind: 'useTool', slot: this.selectedSlot, target: tile })) this.selectSlot(null);
      return;
    }

    const player = this.state.entities[this.state.player.entityId];
    if (player && samePos(player.pos, tile)) return;
    if (this.tryPush(tile)) return;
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
    // a clerk that announced 'alarm' presses it in this enemy phase; heat rising then is the alarm
    const alarmArmed =
      action.kind === 'endTurn' && Object.values(this.state.entities).some((e) => e.intent?.kind === 'alarm');
    const heatBefore = this.state.heat;
    try {
      ({ state: this.state, events } = engine.step(this.state, action, this.pack));
    } catch (err) {
      if (!(err instanceof IllegalActionError)) throw err;
      this.hud.toast(checkAction(this.state, action, this.pack) ?? err.message);
      return false;
    }
    if (alarmArmed && this.state.heat > heatBefore) {
      this.cameras.main.flash(220, 255, 23, 68);
      this.hud.toast(t(this.pack, 'ui.toastAlarm'));
    }
    this.animate(events);
    return true;
  }

  /**
   * Plays the step's events in order — tweened moves, catch flash, pickup numbers — then snaps
   * everything to the new state and shows the end panel if the heist is over.
   */
  private animate(events: GameEvent[]): void {
    // new entities appear at their 'spawned' event (from where they spawned); others jump in now
    const spawnedNow = new Set(events.flatMap((e) => (e.kind === 'spawned' ? [e.entity.id] : [])));
    for (const e of Object.values(this.state.entities)) {
      if (!this.display.has(e.id) && !spawnedNow.has(e.id)) this.display.set(e.id, shownOf(e));
    }
    this.drawTileEffects();
    const run = ++this.playback;
    const queue = [...events];
    this.animating = true;
    this.hoverPath = null;
    this.drawOverlay();
    const next = (): void => {
      if (run !== this.playback) return;
      const ev = queue.shift();
      if (!ev) {
        this.finishAnimation();
        return;
      }
      const shown = 'entityId' in ev ? this.display.get(ev.entityId) : undefined;
      switch (ev.kind) {
        case 'moved':
          if (!shown) return next();
          this.tweens.add({ targets: shown.pos, x: ev.to.x, y: ev.to.y, duration: STEP_MS, onComplete: next });
          return;
        case 'lootTaken':
          if (shown) this.floatText(shown.pos, t(this.pack, 'ui.lootGain', { n: ev.value }));
          return next();
        case 'removed':
          this.display.delete(ev.entityId);
          return next();
        case 'spawned':
          this.display.set(ev.entity.id, shownOf(ev.entity));
          return next();
        case 'turned':
          if (!shown) return next();
          shown.facing = ev.facing;
          this.time.delayedCall(TURNED_PAUSE_MS, next);
          return;
        case 'awarenessChanged':
          if (shown) shown.awareness = ev.to;
          return next();
        case 'statusAdded':
          if (shown) shown.statuses.push(ev.status.kind);
          return next();
        case 'spotted':
          this.cameras.main.flash(120, 255, 159, 28);
          this.cameras.main.shake(120, 0.004);
          this.hud.toast(t(this.pack, 'ui.toastSpotted'));
          this.time.delayedCall(SPOTTED_PAUSE_MS, next);
          return;
        case 'heatChanged':
          this.hud.setHeat(ev.to, ev.to > ev.from);
          return next();
        case 'caught':
          this.cameras.main.flash(140, 230, 57, 70);
          this.cameras.main.shake(160, 0.006);
          this.hud.toast(t(this.pack, 'ui.caught'));
          this.time.delayedCall(CAUGHT_PAUSE_MS, next);
          return;
        default:
          return next();
      }
    };
    next();
  }

  private finishAnimation(): void {
    this.animating = false;
    this.display.clear();
    for (const e of Object.values(this.state.entities)) this.display.set(e.id, shownOf(e));
    this.drawTileEffects();
    if (this.selectedSlot !== null && toolTargets(this.state, this.selectedSlot, this.pack).length === 0) {
      this.selectedSlot = null;
    }
    this.refreshHoverPath();
    this.hud.update(this.state);
    this.updateToolBar();
    this.drawOverlay();
    this.drawEntities();
    const result = heistResult(this.state);
    if (result) this.endPanel.show(result, this.state.turn);
  }

  /** Small number that rises and fades from a tile, e.g. loot value on pickup. */
  private floatText(tile: Vec2, text: string): void {
    const c = tileCenter(tile, this.origin);
    const label = this.add
      .text(Math.round(c.x), Math.round(c.y - 6), text, { fontFamily: 'monospace', fontSize: '8px', color: '#ffd166' })
      .setOrigin(0.5, 1)
      .setDepth(5);
    this.floaters.add(label);
    this.tweens.add({
      targets: label,
      y: label.y - 14,
      alpha: 0,
      duration: FLOAT_MS,
      onComplete: () => {
        this.floaters.delete(label);
        label.destroy();
      },
    });
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  /** Tool range or hover path preview, plus every enemy's intent arrow (hidden while pieces move). */
  private drawOverlay(): void {
    const g = this.overlayGfx;
    g.clear();
    for (const p of this.hoverPath ?? []) drawTileHighlight(g, p, this.origin, PLAYER_COLOR, 0.35);
    if (this.animating) return;
    const enemies = Object.values(this.state.entities).filter((e) => e.kind === 'enemy');
    // cones straight from the engine (hay bales already cut them)
    for (const e of enemies) drawCone(g, sightTiles(this.state, this.pack, e.id), this.origin, e.awareness ?? 'unaware');
    this.drawToolRange(g);
    for (const e of enemies) {
      const path = intentPath(e.intent);
      if (path) drawPathArrow(g, e.pos, path, this.origin);
      if (e.intent?.kind === 'turn') drawTurnHint(g, e.pos, e.intent.facing, this.origin);
      if (e.intent?.kind === 'alarm') drawAlarmFrame(g, e.pos, this.origin);
    }
  }

  /** Exactly the engine's legal targets for the armed slot. */
  private drawToolRange(g: Phaser.GameObjects.Graphics): void {
    if (this.selectedSlot === null) return;
    for (const p of toolTargets(this.state, this.selectedSlot, this.pack)) {
      drawTileHighlight(g, p, this.origin, TOOL_COLOR, samePos(p, this.hoverTile) ? 0.75 : 0.25);
    }
  }

  private drawTileEffects(): void {
    this.effectsGfx.clear();
    drawTileEffects(this.effectsGfx, this.state.tileEffects, this.origin);
  }

  private drawEntities(): void {
    const g = this.entityGfx;
    g.clear();
    const shown = [...this.display.entries()].sort(([, a], [, b]) => a.style.layer - b.style.layer);
    for (const [, s] of shown) drawShown(g, s, this.origin);
    this.drawGlyphs();
  }

  /** '?' / '!' (and stun / lure marks) above enemies, following their drawn position. */
  private drawGlyphs(): void {
    for (const [id, text] of this.glyphs) {
      if (!this.display.has(id)) {
        text.destroy();
        this.glyphs.delete(id);
      }
    }
    for (const [id, s] of this.display) {
      if (!s.style.facing) continue;
      const glyph = statusGlyph(s);
      let text = this.glyphs.get(id);
      if (!glyph) {
        text?.setVisible(false);
        continue;
      }
      if (!text) {
        text = this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '8px', fontStyle: 'bold' }).setOrigin(0.5, 1).setDepth(4);
        this.glyphs.set(id, text);
      }
      const c = tileCenter(s.pos, this.origin);
      text
        .setText(glyph)
        .setColor(glyph === '!' ? '#ff4d6d' : glyph === '?' ? '#ffb703' : '#e0e1dd')
        .setPosition(Math.round(c.x), Math.round(c.y - 7))
        .setVisible(true);
    }
  }
}
