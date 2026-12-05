import Phaser from 'phaser';
import { loadContentPack } from '../content';
import { pickBark } from '../city';
import { checkAction, DIR_VEC, engine, heistResult, IllegalActionError, pathTo, sightTiles, toolTargets } from '../core';
import {
  DIRS,
  type Action,
  type ContentPack,
  type Dir,
  type GameEvent,
  type GameState,
  type Rng,
  type SaveFile,
  type TileEffect,
  type Vec2,
} from '../core/types';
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
import { TOOL_COLOR, ToolBar } from '../ui/ToolBar';
import { barkRng, concludeHeist, type PreparedHeist } from './campaign';
import { devHook } from './devHook';
import { defaultLoadout, urlSeed } from './loadout';

const STEP_MS = 90;
/** Pause after a catch so the flash reads before the push-back. */
const CAUGHT_PAUSE_MS = 280;
/** Pause on 'spotted' and on a camera turn so the change reads before play continues. */
const SPOTTED_PAUSE_MS = 220;
const TURNED_PAUSE_MS = 120;
const ROOM_FADE_MS = 160;
const FLOAT_MS = 800;

const KEY_DIRS: Record<string, Dir> = { KeyW: 'N', KeyD: 'E', KeyS: 'S', KeyA: 'W' };
const KEY_SLOTS: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2 };

const BARK_MS = 1800;
/** These always speak; anything else waits until the previous bubble is gone. */
const URGENT_BARKS = new Set(['caught', 'lowHeart', 'lost', 'escaped']);

/** Campaign heists come with the save and the city's preparations; without them it is a quick heist. */
export interface GameData {
  campaign?: { save: SaveFile; prepared: PreparedHeist };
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
  /** Tile effects as drawn; follows tileEffectAdded/Removed during playback, snaps to state after. */
  private shownEffects: TileEffect[] = [];
  /** floor/room whose grid is drawn; a change (room cleared) redraws the grid */
  private drawnRoom = '';
  private hoverTile: Vec2 | null = null;
  private hoverPath: Vec2[] | null = null;
  /** Loadout slot armed for targeting, or null when clicks move. */
  private selectedSlot: number | null = null;
  private animating = false;
  /** Floating numbers still on screen; destroyed on restart (killAll stops their own cleanup). */
  private readonly floaters = new Set<Phaser.GameObjects.Text>();
  /** Bumped on restart so callbacks from an abandoned playback do nothing. */
  private playback = 0;
  private campaign: GameData['campaign'];
  private barks!: Rng;
  private bubble: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('Game');
  }

  init(data: GameData): void {
    this.campaign = data.campaign;
  }

  create(): void {
    // the scene object is reused between heists: drop references to last run's (destroyed) objects
    this.display.clear();
    this.glyphs.clear();
    this.floaters.clear();
    this.bubble = null;
    this.hoverTile = null;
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

    const hook = devHook();
    hook.scene = () => 'Game';
    hook.state = () => this.state;
    hook.cms = () => [...(this.campaign?.prepared.countermeasures ?? [])];
    if (this.campaign) {
      const { save } = this.campaign;
      hook.save = () => save;
    }
    if (import.meta.env.DEV) {
      // dev-only: change one tile (e.g. put a vault next to the farmer to try openVault)
      hook.debugSetTile = (x, y, tile) => {
        const s = structuredClone(this.state);
        s.grid.tiles[y * s.grid.width + x] = tile;
        this.state = s;
        this.drawRoom();
        this.finishAnimation();
      };
    }

    this.startHeist(this.campaign?.prepared.seed ?? urlSeed() ?? Date.now() % 100_000);
  }

  override update(): void {
    if (this.animating) this.drawEntities();
  }

  private startHeist(seed: number): void {
    this.tweens.killAll();
    for (const f of this.floaters) f.destroy();
    this.floaters.clear();
    this.bubble = null;
    this.playback++;
    this.animating = false;
    this.selectedSlot = null;
    this.endPanel.hide();
    this.state = engine.newHeist(
      this.pack,
      this.campaign?.prepared.options ?? { seed, districtId: 'branch', loadout: defaultLoadout(this.pack), countermeasures: [] },
    );
    this.barks = barkRng(seed);
    this.drawRoom();
    this.display.clear();
    this.finishAnimation();
    this.bark(['heistStart']);
  }

  /** (Re)draw the grid of the room the state is in, centred; entities follow from `display`. */
  private drawRoom(): void {
    this.drawnRoom = `${this.state.floor}:${this.state.room}`;
    this.origin = centeredOrigin(this.state.grid, this.scale.width, this.scale.height);
    this.gridGfx.clear();
    drawGrid(this.gridGfx, this.state.grid, this.origin);
    this.hoverTile = null;
    this.hoverPath = null;
  }

  /** Swap to the room the state is in now: grid, entities and tile effects all from state. */
  private enterRoom(): void {
    this.drawRoom();
    this.display.clear();
    for (const e of Object.values(this.state.entities)) this.display.set(e.id, shownOf(e));
    this.shownEffects = structuredClone(this.state.tileEffects);
    this.drawTileEffects();
    this.drawEntities();
  }

  private get isOver(): boolean {
    return this.state.phase === 'won' || this.state.phase === 'lost';
  }

  // ─── Input ────────────────────────────────────────────────────────────────

  private onKey(ev: KeyboardEvent): void {
    // quick heists restart with R; campaign heists can't be re-rolled
    if (ev.code === 'KeyR' && !this.campaign) {
      this.startHeist(this.state.seed + 1);
      return;
    }
    if (this.isOver) {
      if (this.campaign && !this.animating && (ev.code === 'Space' || ev.code === 'Enter')) {
        ev.preventDefault();
        this.toSummary();
      }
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
    if (ev.code === 'KeyV') {
      this.act({ kind: 'openVault' });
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
    if (this.state.grid.tiles[tile.y * width + tile.x] === 'vault') {
      this.act({ kind: 'openVault' });
      return;
    }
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
    this.bark(barkTags(events, action));
    return true;
  }

  /** Fold the finished heist into the campaign save and show the summary. */
  private toSummary(): void {
    const result = heistResult(this.state);
    if (!this.campaign || !result) return;
    const outcome = concludeHeist(this.campaign.save, result, this.campaign.prepared, this.pack);
    this.scene.start('Summary', { outcome, result });
  }

  /** A short speech bubble over the farmer, picked from the bark pool for the first tag that has lines. */
  private bark(tags: string[]): void {
    for (const tag of tags) {
      if (this.bubble && !URGENT_BARKS.has(tag)) continue;
      const key = pickBark(this.pack, [tag], this.barks);
      if (!key) continue;
      const player = this.state.entities[this.state.player.entityId];
      if (!player) return;
      const c = tileCenter(player.pos, this.origin);
      const bubble = this.add
        .text(Math.round(c.x), Math.round(c.y - 12), t(this.pack, key), {
          fontFamily: 'monospace',
          fontSize: '8px',
          color: '#1b1b1b',
          backgroundColor: '#f8f9fa',
          padding: { x: 3, y: 2 },
          wordWrap: { width: 180 },
        })
        .setOrigin(0.5, 1)
        .setDepth(6);
      this.bubble?.destroy();
      this.floaters.delete(this.bubble!);
      this.bubble = bubble;
      // keep it on screen
      bubble.setX(Math.round(Phaser.Math.Clamp(bubble.x, bubble.width / 2 + 2, this.scale.width - bubble.width / 2 - 2)));
      this.floaters.add(bubble);
      this.tweens.add({
        targets: bubble,
        alpha: 0,
        delay: BARK_MS,
        duration: 300,
        onComplete: () => {
          this.floaters.delete(bubble);
          if (this.bubble === bubble) this.bubble = null;
          bubble.destroy();
        },
      });
      return;
    }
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
        case 'lootTaken': {
          // the vault's haul has no entity: float it over the farmer
          const at = shown?.pos ?? this.display.get(this.state.player.entityId)?.pos;
          if (at) this.floatText(at, t(this.pack, 'ui.lootGain', { n: ev.value }));
          return next();
        }
        case 'removed':
          this.display.delete(ev.entityId);
          return next();
        case 'spawned':
          this.display.set(ev.entity.id, shownOf(ev.entity));
          if (ev.entity.kind === 'enemy' && this.state.escapeTurnsLeft !== null) {
            // reinforcements: ring at the spot + toast, then a beat so it registers
            this.pingTile(ev.entity.pos, 0xff4d6d);
            this.hud.toast(t(this.pack, 'ui.reinforcements'));
            this.time.delayedCall(SPOTTED_PAUSE_MS, next);
            return;
          }
          return next();
        case 'roomCleared':
          // fade, rebuild from the new room in state, fade back in, then the new room's events
          this.cameras.main.fadeOut(ROOM_FADE_MS, 11, 11, 26);
          this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
            if (run !== this.playback) return;
            this.enterRoom();
            this.hud.update(this.state);
            this.hud.toast(t(this.pack, 'ui.roomEntered', { floor: ev.nextFloor + 1, room: ev.nextRoom + 1 }));
            this.cameras.main.fadeIn(ROOM_FADE_MS, 11, 11, 26);
            this.time.delayedCall(ROOM_FADE_MS, next);
          });
          return;
        case 'vaultOpened':
          this.cameras.main.flash(260, 208, 0, 0);
          this.cameras.main.shake(260, 0.008);
          this.hud.toast(t(this.pack, 'ui.vaultOpened'));
          this.time.delayedCall(CAUGHT_PAUSE_MS, next);
          return;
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
        case 'tileEffectAdded':
          this.shownEffects.push(ev.effect);
          this.drawTileEffects();
          return next();
        case 'tileEffectRemoved':
          this.shownEffects = this.shownEffects.filter(
            (t) => !(samePos(t.pos, ev.pos) && (ev.sourceId === undefined || t.sourceId === ev.sourceId)),
          );
          this.drawTileEffects();
          return next();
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
    if (this.drawnRoom !== `${this.state.floor}:${this.state.room}`) this.drawRoom();
    this.display.clear();
    for (const e of Object.values(this.state.entities)) this.display.set(e.id, shownOf(e));
    this.shownEffects = structuredClone(this.state.tileEffects);
    this.drawTileEffects();
    if (this.selectedSlot !== null && toolTargets(this.state, this.selectedSlot, this.pack).length === 0) {
      this.selectedSlot = null;
    }
    this.refreshHoverPath();
    this.hud.update(this.state);
    const canOpenVault = checkAction(this.state, { kind: 'openVault' }, this.pack) === null;
    this.hud.setPrompt(canOpenVault ? t(this.pack, 'ui.vaultPrompt') : null);
    this.updateToolBar();
    this.drawOverlay();
    this.drawEntities();
    const result = heistResult(this.state);
    if (result) this.endPanel.show(result, this.state.turn, this.campaign ? 'ui.endContinue' : 'ui.endRetry');
  }

  /** Expanding ring on a tile (reinforcements arriving). */
  private pingTile(tile: Vec2, color: number): void {
    const c = tileCenter(tile, this.origin);
    const ring = this.add.rectangle(Math.round(c.x), Math.round(c.y), 16, 16).setStrokeStyle(1, color).setDepth(5);
    this.tweens.add({ targets: ring, scale: 2, alpha: 0, duration: 500, onComplete: () => ring.destroy() });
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
    drawTileEffects(this.effectsGfx, this.shownEffects, this.origin);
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

/** Bark tags for one step, most telling first (the scene shows at most one bark per step). */
function barkTags(events: GameEvent[], action: Action): string[] {
  const tags: string[] = [];
  for (const e of events) {
    if (e.kind === 'phaseChanged' && e.to === 'lost') tags.push('lost');
    if (e.kind === 'phaseChanged' && e.to === 'won') tags.push('escaped');
  }
  for (const e of events) {
    if (e.kind === 'caught') tags.push(...(e.heartsLeft === 1 ? ['lowHeart', 'caught'] : ['caught']));
  }
  if (events.some((e) => e.kind === 'spotted')) tags.push('spotted');
  if (events.some((e) => e.kind === 'lootTaken')) tags.push('lootTaken');
  for (const e of events) if (e.kind === 'toolUsed') tags.push(`toolUsed:${e.toolId}`);
  if (action.kind === 'useTool' && !tags.some((x) => x.startsWith('toolUsed'))) tags.push('toolUsed');
  return tags;
}
