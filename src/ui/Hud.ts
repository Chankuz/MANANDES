import Phaser from 'phaser';
import { heistPlan, PLAYER_MOVES_PER_TURN, stepsPerTurn } from '../core';
import type { ContentPack, GameState } from '../core/types';
import { t } from './text';

const FONT = { fontFamily: 'monospace', fontSize: '8px' } as const;
const TOAST_MS = 1600;
const HEAT_W = 60;
const HEAT_H = 6;

/** Tiny code-drawn HUD: status line, heat meter, controls hint, and a short-lived message toast. */
export class Hud {
  private readonly status: Phaser.GameObjects.Text;
  private readonly toastText: Phaser.GameObjects.Text;
  private toastTimer: Phaser.Time.TimerEvent | null = null;
  private readonly heatGfx: Phaser.GameObjects.Graphics;
  private readonly heatX: number;
  private shownHeat = 0;
  private readonly floorText: Phaser.GameObjects.Text;
  private readonly escapeText: Phaser.GameObjects.Text;
  private readonly promptText: Phaser.GameObjects.Text;
  /** rooms per floor for the current heist (from the engine's plan), cached by seed */
  private plan: { seed: number; rooms: number[] } | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly pack: ContentPack,
  ) {
    const { width, height } = scene.scale;
    this.status = scene.add.text(6, 6, '', { ...FONT, color: '#e0e1dd' });
    this.heatX = width - 6 - HEAT_W;
    scene.add.text(this.heatX - 4, 6, t(pack, 'ui.heatLabel'), { ...FONT, color: '#ffb4a2' }).setOrigin(1, 0);
    this.heatGfx = scene.add.graphics();
    this.drawHeat(false);
    this.floorText = scene.add.text(6, 17, '', { ...FONT, color: '#8ecae6' });
    this.escapeText = scene.add.text(width - 6, 18, '', { ...FONT, color: '#ff4d6d', fontStyle: 'bold' }).setOrigin(1, 0);
    this.promptText = scene.add
      .text(width / 2, height - 58, '', { ...FONT, color: '#ffd166', backgroundColor: '#0b0b1a', padding: { x: 3, y: 2 } })
      .setOrigin(0.5, 1)
      .setVisible(false);
    scene.add
      .text(width / 2, height - 6, t(pack, 'ui.controlsHint'), { ...FONT, color: '#6c7393' })
      .setOrigin(0.5, 1);
    this.toastText = scene.add
      .text(width / 2, height - 20, '', { ...FONT, color: '#ff8fa3', backgroundColor: '#0b0b1a', padding: { x: 3, y: 2 } })
      .setOrigin(0.5, 1)
      .setVisible(false);
  }

  update(state: GameState): void {
    const p = state.player;
    const district = this.pack.districts.find((d) => d.id === state.districtId);
    // Steps per turn from the engine's greed rule, for the load carried now (applies from next turn).
    const nextTurnSteps = district ? stepsPerTurn(district, p.carriedValue) : PLAYER_MOVES_PER_TURN;
    // greed only cuts steps from the next turn on, so this turn may still have more left than that
    const maxMoves = Math.max(nextTurnSteps, p.movesLeft);
    this.status.setText(
      t(this.pack, 'ui.hudStatus', {
        turn: state.turn,
        moves: p.movesLeft,
        maxMoves,
        load: nextTurnSteps < PLAYER_MOVES_PER_TURN ? t(this.pack, 'ui.heavyLoad') : '',
        hearts: p.hearts,
        maxHearts: p.maxHearts,
        loot: p.carriedValue,
        seed: state.seed,
      }),
    );
    if (state.heat !== this.shownHeat) this.setHeat(state.heat);

    if (this.plan?.seed !== state.seed) {
      this.plan = { seed: state.seed, rooms: heistPlan(this.pack, state.districtId, state.seed).map((f) => f.length) };
    }
    this.floorText.setText(
      t(this.pack, 'ui.hudFloor', {
        floor: state.floor + 1,
        floors: this.plan.rooms.length,
        room: state.room + 1,
        rooms: this.plan.rooms[state.floor] ?? 1,
      }),
    );
    const left = state.escapeTurnsLeft;
    this.escapeText.setText(left === null ? '' : t(this.pack, 'ui.escapeCountdown', { n: left }));
    this.escapeText.setColor(left !== null && left <= 2 ? '#ffffff' : '#ff4d6d');
    this.escapeText.setBackgroundColor(left !== null && left <= 2 ? '#d00000' : '#0b0b1a');
  }

  /** A standing hint above the tool bar (e.g. "V open the vault"); null hides it. */
  setPrompt(text: string | null): void {
    this.promptText.setText(text ?? '').setVisible(text !== null);
  }

  /** Heat meter 0..100. `pulse` flashes the bar white for a moment (heat just rose). */
  setHeat(heat: number, pulse = false): void {
    this.shownHeat = heat;
    this.drawHeat(pulse);
    if (pulse) this.scene.time.delayedCall(140, () => this.drawHeat(false));
  }

  private drawHeat(flash: boolean): void {
    const g = this.heatGfx;
    const y = 8;
    const fill = Math.round((HEAT_W - 2) * Math.max(0, Math.min(100, this.shownHeat)) / 100);
    // yellow (0xffd166) → red (0xe63946) as it climbs
    const k = Math.max(0, Math.min(100, this.shownHeat)) / 100;
    const mix = (from: number, to: number) => Math.round(from + (to - from) * k);
    const color = (mix(0xff, 0xe6) << 16) | (mix(0xd1, 0x39) << 8) | mix(0x66, 0x46);
    g.clear();
    g.fillStyle(0x6c7393).fillRect(this.heatX, y, HEAT_W, HEAT_H);
    g.fillStyle(0x1c1d2b).fillRect(this.heatX + 1, y + 1, HEAT_W - 2, HEAT_H - 2);
    g.fillStyle(flash ? 0xffffff : color).fillRect(this.heatX + 1, y + 1, fill, HEAT_H - 2);
  }

  toast(message: string): void {
    this.toastText.setText(message).setVisible(true);
    this.toastTimer?.remove();
    this.toastTimer = this.scene.time.delayedCall(TOAST_MS, () => this.toastText.setVisible(false));
  }
}
