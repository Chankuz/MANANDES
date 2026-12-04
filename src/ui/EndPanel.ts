import Phaser from 'phaser';
import type { ContentPack, HeistResult } from '../core/types';
import { t } from './text';

const W = 300;
const H = 84;

/** Centred panel shown when the heist ends: outcome line, loot and turns, and the retry key. */
export class EndPanel {
  private readonly container: Phaser.GameObjects.Container;
  private readonly title: Phaser.GameObjects.Text;
  private readonly details: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    private readonly pack: ContentPack,
  ) {
    const { width, height } = scene.scale;
    const box = scene.add.graphics();
    box.fillStyle(0x0b0b1a, 0.92).fillRect(-W / 2, -H / 2, W, H);
    box.fillStyle(0x6c7393).fillRect(-W / 2, -H / 2, W, 1).fillRect(-W / 2, H / 2 - 1, W, 1);
    box.fillRect(-W / 2, -H / 2, 1, H).fillRect(W / 2 - 1, -H / 2, 1, H);
    const style = { fontFamily: 'monospace', align: 'center', wordWrap: { width: W - 20 } } as const;
    this.title = scene.add.text(0, -26, '', { ...style, fontSize: '8px' }).setOrigin(0.5, 0.5);
    this.details = scene.add.text(0, 2, '', { ...style, fontSize: '8px', color: '#e0e1dd' }).setOrigin(0.5, 0.5);
    this.hint = scene.add.text(0, 28, '', { ...style, fontSize: '8px', color: '#ffd166' }).setOrigin(0.5, 0.5);
    this.container = scene.add
      .container(Math.floor(width / 2), Math.floor(height / 2), [box, this.title, this.details, this.hint])
      .setDepth(10)
      .setVisible(false);
  }

  /** `turn` is the turn the heist ended on (matches the HUD; stats.turns only counts finished enemy phases). */
  /** `hintKey`: what the next key does — retry (quick heist) or continue (campaign). */
  show(result: HeistResult, turn: number, hintKey = 'ui.endRetry'): void {
    this.hint.setText(t(this.pack, hintKey));
    const won = result.outcome === 'escaped';
    this.title.setText(t(this.pack, won ? 'ui.heistWon' : 'ui.heistLost')).setColor(won ? '#80ed99' : '#ff8fa3');
    this.details.setText(t(this.pack, 'ui.endStats', { loot: result.lootValue, turns: turn }));
    this.container.setVisible(true);
  }

  hide(): void {
    this.container.setVisible(false);
  }
}
