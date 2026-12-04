import Phaser from 'phaser';
import { PLAYER_MOVES_PER_TURN, stepsPerTurn } from '../core';
import type { ContentPack, GameState } from '../core/types';
import { t } from './text';

const FONT = { fontFamily: 'monospace', fontSize: '8px' } as const;
const TOAST_MS = 1600;

/** Tiny code-drawn HUD: status line, controls hint, and a short-lived message toast. */
export class Hud {
  private readonly status: Phaser.GameObjects.Text;
  private readonly load: Phaser.GameObjects.Text;
  private readonly toastText: Phaser.GameObjects.Text;
  private toastTimer: Phaser.Time.TimerEvent | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly pack: ContentPack,
  ) {
    const { width, height } = scene.scale;
    this.status = scene.add.text(6, 6, '', { ...FONT, color: '#e0e1dd' });
    this.load = scene.add.text(6, 17, '', { ...FONT, color: '#ffd166' });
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
    const steps = district ? stepsPerTurn(district, p.carriedValue) : PLAYER_MOVES_PER_TURN;
    this.status.setText(
      t(this.pack, 'ui.hudStatus', {
        turn: state.turn,
        moves: p.movesLeft,
        hearts: p.hearts,
        maxHearts: p.maxHearts,
        seed: state.seed,
      }),
    );
    this.load.setText(
      t(this.pack, 'ui.hudLoad', {
        loot: p.carriedValue,
        steps,
        load: steps < PLAYER_MOVES_PER_TURN ? t(this.pack, 'ui.heavyLoad') : '',
      }),
    );
  }

  toast(message: string): void {
    this.toastText.setText(message).setVisible(true);
    this.toastTimer?.remove();
    this.toastTimer = this.scene.time.delayedCall(TOAST_MS, () => this.toastText.setVisible(false));
  }
}
