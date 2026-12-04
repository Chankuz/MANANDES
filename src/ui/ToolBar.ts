import Phaser from 'phaser';
import type { ContentPack, GameState } from '../core/types';
import { t } from './text';

/** Loadout is always 3 tools (HeistOptions.loadout). */
export const LOADOUT_SLOTS = 3;
export const TOOL_COLOR = 0x80ed99;

const SLOT_W = 112;
const SLOT_H = 16;
const GAP = 6;
const FONT = { fontFamily: 'monospace', fontSize: '8px' } as const;

/** Three code-drawn loadout slots: key number, tool name, uses left. Clicking a slot selects it. */
export class ToolBar {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly labels: Phaser.GameObjects.Text[] = [];
  private readonly x0: number;
  private readonly y: number;

  constructor(scene: Phaser.Scene, onPick: (slot: number) => void) {
    const { width, height } = scene.scale;
    this.x0 = Math.floor((width - (LOADOUT_SLOTS * SLOT_W + (LOADOUT_SLOTS - 1) * GAP)) / 2);
    this.y = height - 52;
    this.gfx = scene.add.graphics();
    for (let i = 0; i < LOADOUT_SLOTS; i++) {
      const x = this.slotX(i);
      this.labels.push(scene.add.text(x + 5, this.y + 4, '', FONT));
      scene.add
        .zone(x, this.y, SLOT_W, SLOT_H)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
          ev.stopPropagation();
          onPick(i);
        });
    }
  }

  /** `usable[i]` false dims slot i (engine offers no target for it right now). */
  update(state: GameState, pack: ContentPack, selected: number | null, usable: boolean[]): void {
    const g = this.gfx;
    g.clear();
    for (let i = 0; i < LOADOUT_SLOTS; i++) {
      const slot = state.player.loadout[i];
      const tool = slot && pack.tools.find((t) => t.id === slot.toolId);
      const x = this.slotX(i);
      const isSelected = selected === i;
      g.fillStyle(isSelected ? TOOL_COLOR : 0x2b2f44);
      g.fillRect(x, this.y, SLOT_W, SLOT_H);
      g.fillStyle(isSelected ? 0x1b3a2a : 0x1c1d2b);
      g.fillRect(x + 1, this.y + 1, SLOT_W - 2, SLOT_H - 2);
      const empty = !slot || !usable[i];
      this.labels[i]!
        .setText(slot && tool ? `${i + 1} ${t(pack, tool.nameKey)}  ${t(pack, 'ui.usesLeft', { n: slot.usesLeft })}` : `${i + 1} -`)
        .setColor(isSelected ? '#c7f9cc' : empty ? '#4a4f68' : '#e0e1dd');
    }
  }

  private slotX(i: number): number {
    return this.x0 + i * (SLOT_W + GAP);
  }
}
