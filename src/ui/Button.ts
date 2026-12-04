import Phaser from 'phaser';

const FONT = { fontFamily: 'monospace', fontSize: '8px' } as const;
const PAD_X = 8;
const H = 16;

/** Code-drawn text button: framed label, hover highlight, click or keyboard shortcut handled by the scene. */
export class Button {
  private readonly box: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private readonly zone: Phaser.GameObjects.Zone;
  private enabled = true;
  private hover = false;
  private w = 0;

  constructor(
    scene: Phaser.Scene,
    private readonly x: number,
    private readonly y: number,
    text: string,
    onClick: () => void,
    private readonly minWidth = 0,
  ) {
    this.box = scene.add.graphics();
    this.label = scene.add.text(0, 0, '', FONT).setOrigin(0.5, 0.5);
    this.zone = scene.add.zone(0, 0, 1, 1).setOrigin(0.5, 0.5).setInteractive({ useHandCursor: true });
    this.zone.on('pointerover', () => ((this.hover = true), this.draw()));
    this.zone.on('pointerout', () => ((this.hover = false), this.draw()));
    this.zone.on('pointerdown', () => this.enabled && onClick());
    this.setText(text);
  }

  setText(text: string): this {
    this.label.setText(text);
    this.w = Math.max(this.minWidth, Math.ceil(this.label.width) + PAD_X * 2);
    this.w += this.w % 2;
    this.label.setPosition(Math.round(this.x), Math.round(this.y));
    this.zone.setPosition(this.x, this.y).setSize(this.w, H);
    this.zone.input?.hitArea.setTo(0, 0, this.w, H);
    this.draw();
    return this;
  }

  setEnabled(on: boolean): this {
    this.enabled = on;
    this.draw();
    return this;
  }

  private draw(): void {
    const left = Math.round(this.x - this.w / 2);
    const top = Math.round(this.y - H / 2);
    const lit = this.enabled && this.hover;
    this.box.clear();
    this.box.fillStyle(lit ? 0x80ed99 : this.enabled ? 0x6c7393 : 0x2b2f44).fillRect(left, top, this.w, H);
    this.box.fillStyle(lit ? 0x1b3a2a : 0x1c1d2b).fillRect(left + 1, top + 1, this.w - 2, H - 2);
    this.label.setColor(!this.enabled ? '#4a4f68' : lit ? '#c7f9cc' : '#e0e1dd');
  }
}
