import Phaser from 'phaser';
import { loadContentPack } from '../content';

// Placeholder scene from Phase 0 — replace in C-01/C-02.
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const pack = loadContentPack();
    const { width, height } = this.scale;
    this.add
      .text(width / 2, height / 2 - 10, 'BARN TO BANK', { fontFamily: 'monospace', fontSize: '24px', color: '#ffd166' })
      .setOrigin(0.5);
    this.add
      .text(width / 2, height / 2 + 18, `content v${pack.version} · scaffold`, {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#8ecae6',
      })
      .setOrigin(0.5);
  }
}
