import Phaser from 'phaser';
import type { GameState } from '../core/types';

const FONT = { fontFamily: 'monospace', fontSize: '8px' } as const;
const TOAST_MS = 1600;

/** Tiny code-drawn HUD: status line, controls hint, and a short-lived message toast. */
export class Hud {
  private readonly status: Phaser.GameObjects.Text;
  private readonly toastText: Phaser.GameObjects.Text;
  private toastTimer: Phaser.Time.TimerEvent | null = null;

  constructor(private readonly scene: Phaser.Scene) {
    const { width, height } = scene.scale;
    this.status = scene.add.text(6, 6, '', { ...FONT, color: '#e0e1dd' });
    scene.add
      .text(width / 2, height - 6, 'click / WASD move · 1-3 tool · SPACE end turn · R restart', { ...FONT, color: '#6c7393' })
      .setOrigin(0.5, 1);
    this.toastText = scene.add
      .text(width / 2, height - 20, '', { ...FONT, color: '#ff8fa3', backgroundColor: '#0b0b1a', padding: { x: 3, y: 2 } })
      .setOrigin(0.5, 1)
      .setVisible(false);
  }

  update(state: GameState): void {
    const p = state.player;
    const phase = state.phase === 'player' ? '' : `  ·  ${state.phase.toUpperCase()}`;
    this.status.setText(
      `TURN ${state.turn}  ·  MOVES ${p.movesLeft}  ·  HEARTS ${p.hearts}/${p.maxHearts}  ·  seed ${state.seed}${phase}`,
    );
  }

  toast(message: string): void {
    this.toastText.setText(message).setVisible(true);
    this.toastTimer?.remove();
    this.toastTimer = this.scene.time.delayedCall(TOAST_MS, () => this.toastText.setVisible(false));
  }
}
