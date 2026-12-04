import Phaser from 'phaser';
import { loadContentPack } from '../content';
import type { ContentPack, CountermeasureId, SaveFile } from '../core/types';
import { Button } from '../ui/Button';
import { t } from '../ui/text';
import { prepareHeist, type PreparedHeist } from './campaign';
import { devHook } from './devHook';
import { defaultLoadout } from './loadout';

const CARD_W = 200;
const CARD_H = 84;

/** Placeholder icon colour per countermeasure (until icons exist). */
const CM_COLORS: Record<CountermeasureId, number> = {
  routeGuards: 0xe63946,
  motionSensors: 0x48cae4,
  animalSpeakers: 0xf4a261,
  extraCleaners: 0x90be6d,
  fastCameras: 0x8d99ae,
  extraRiot: 0x9d0208,
};

export interface PreHeistData {
  save: SaveFile;
}

/** Shows the 2 countermeasures the city picked for this heist, then starts it. */
export class PreHeistScene extends Phaser.Scene {
  private pack!: ContentPack;
  private save!: SaveFile;
  private prepared!: PreparedHeist;

  constructor() {
    super('PreHeist');
  }

  init(data: PreHeistData): void {
    this.save = data.save;
  }

  create(): void {
    this.pack = loadContentPack();
    this.prepared = prepareHeist(this.save, this.pack, defaultLoadout(this.pack));
    const hook = devHook();
    hook.scene = () => 'PreHeist';
    hook.save = () => this.save;
    hook.cms = () => [...this.prepared.countermeasures];

    const { width } = this.scale;
    const cx = Math.floor(width / 2);
    const text = (y: number, s: string, size: string, color: string) =>
      this.add.text(cx, y, s, { fontFamily: 'monospace', fontSize: size, color }).setOrigin(0.5);

    text(40, t(this.pack, 'ui.preheistTitle', { n: this.save.dossier.length + 1 }), '16px', '#ffd166');
    text(62, t(this.pack, 'ui.farmDebt', { debt: this.save.farmDebt }), '8px', '#8ecae6');
    text(98, t(this.pack, 'ui.preheistIntro'), '8px', '#e0e1dd');

    this.prepared.countermeasures.forEach((id, i) => this.card(cx + (i === 0 ? -1 : 1) * (CARD_W / 2 + 8), 160, id));

    new Button(this, cx - 70, 240, t(this.pack, 'ui.preheistStart'), () => this.begin(), 150);
    new Button(this, cx + 70, 240, t(this.pack, 'ui.backToTitle'), () => this.scene.start('Title'), 110);
    this.input.keyboard?.on('keydown', (ev: KeyboardEvent) => {
      if (ev.code === 'Space' || ev.code === 'Enter') {
        ev.preventDefault();
        this.begin();
      } else if (ev.code === 'Escape') this.scene.start('Title');
    });
  }

  /** Countermeasure card: icon placeholder (coloured square + initial), name, and the city's reason. */
  private card(x: number, y: number, id: CountermeasureId): void {
    const def = this.pack.countermeasures.find((c) => c.id === id);
    const name = def ? t(this.pack, def.nameKey) : id;
    const left = Math.round(x - CARD_W / 2);
    const top = Math.round(y - CARD_H / 2);
    const g = this.add.graphics();
    g.fillStyle(0x6c7393).fillRect(left, top, CARD_W, CARD_H);
    g.fillStyle(0x1c1d2b).fillRect(left + 1, top + 1, CARD_W - 2, CARD_H - 2);
    g.fillStyle(CM_COLORS[id]).fillRect(left + 10, top + 10, 24, 24);
    this.add
      .text(left + 22, top + 22, name.charAt(0), { fontFamily: 'monospace', fontSize: '16px', color: '#0b0b1a' })
      .setOrigin(0.5);
    this.add.text(left + 42, top + 12, name, {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#ffd166',
      wordWrap: { width: CARD_W - 52 },
    });
    if (def) {
      this.add.text(left + 10, top + 42, t(this.pack, def.dossierLineKey), {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#c9ccd5',
        wordWrap: { width: CARD_W - 20 },
      });
    }
  }

  private begin(): void {
    this.scene.start('Game', { campaign: { save: this.save, prepared: this.prepared } });
  }
}
