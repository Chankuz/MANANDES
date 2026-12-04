import Phaser from 'phaser';
import { loadContentPack } from '../content';
import type { ContentPack, HeistResult } from '../core/types';
import { Button } from '../ui/Button';
import { t } from '../ui/text';
import { newCampaign, setGraceMode, type HeistOutcome } from './campaign';
import { devHook } from './devHook';

export interface SummaryData {
  outcome: HeistOutcome;
  result: HeistResult;
}

const WRAP = 440;

/** After a heist: debt change, the newspaper headline, new dossier lines and the bank's letter. */
export class SummaryScene extends Phaser.Scene {
  private pack!: ContentPack;
  private data_!: SummaryData;

  constructor() {
    super('Summary');
  }

  init(data: SummaryData): void {
    this.data_ = data;
  }

  create(): void {
    this.pack = loadContentPack();
    const { outcome, result } = this.data_;
    const { entry } = outcome;
    const hook = devHook();
    hook.scene = () => 'Summary';
    hook.save = () => outcome.save;
    hook.summary = () => ({
      debtBefore: outcome.debtBefore,
      debtAfter: outcome.debtAfter,
      headlineKey: entry.headlineKey,
      lineKeys: [...entry.lineKeys],
      letterKey: outcome.letterKey,
    });

    const { width } = this.scale;
    const cx = Math.floor(width / 2);
    const won = result.outcome === 'escaped';
    const cleared = outcome.debtAfter === 0;
    const style = (size: string, color: string) => ({ fontFamily: 'monospace', fontSize: size, color, align: 'center', wordWrap: { width: WRAP } });

    this.add.text(cx, 22, t(this.pack, won ? 'ui.heistWon' : 'ui.heistLost'), style('8px', won ? '#80ed99' : '#ff8fa3')).setOrigin(0.5, 0);
    this.add
      .text(cx, 40, t(this.pack, 'ui.summaryDebt', { before: outcome.debtBefore, after: outcome.debtAfter, paid: outcome.paid }), style('8px', '#8ecae6'))
      .setOrigin(0.5, 0);

    // headline as a little newspaper strip
    const g = this.add.graphics();
    g.fillStyle(0xe9e4d4).fillRect(cx - WRAP / 2 - 10, 60, WRAP + 20, 34);
    this.add
      .text(cx, 77, entry.headlineKey ? t(this.pack, entry.headlineKey) : '', { ...style('8px', '#1b1b1b'), fontStyle: 'bold' })
      .setOrigin(0.5);

    let y = 108;
    this.add.text(cx, y, t(this.pack, 'ui.summaryDossier'), style('8px', '#ffd166')).setOrigin(0.5, 0);
    y += 14;
    for (const key of entry.lineKeys) {
      const line = this.add.text(cx, y, `- ${t(this.pack, key)}`, style('8px', '#c9ccd5')).setOrigin(0.5, 0);
      y += Math.ceil(line.height) + 3;
    }

    y += 8;
    this.add.text(cx, y, t(this.pack, 'ui.summaryLetter'), style('8px', '#ffd166')).setOrigin(0.5, 0);
    y += 14;
    if (outcome.letterKey) {
      this.add
        .text(cx, y, t(this.pack, outcome.letterKey, { debt: outcome.debtAfter, paid: outcome.paid }), {
          ...style('8px', '#e0e1dd'),
          fontStyle: 'italic',
        })
        .setOrigin(0.5, 0);
    }

    if (cleared) {
      this.add.text(cx, 290, t(this.pack, 'ui.campaignWon'), style('8px', '#80ed99')).setOrigin(0.5);
      new Button(this, cx - 70, 320, t(this.pack, 'ui.titleNew'), () => this.restart(), 140);
    } else {
      new Button(this, cx - 70, 320, t(this.pack, 'ui.summaryNext'), () => this.next(), 140);
    }
    new Button(this, cx + 70, 320, t(this.pack, 'ui.summaryTitle'), () => this.scene.start('Title'), 110);

    this.input.keyboard?.on('keydown', (ev: KeyboardEvent) => {
      if ((ev.code === 'Space' || ev.code === 'Enter') && !cleared) {
        ev.preventDefault();
        this.next();
      } else if (ev.code === 'KeyN' && cleared) this.restart();
      else if (ev.code === 'KeyT') this.scene.start('Title');
    });
  }

  private next(): void {
    this.scene.start('PreHeist', { save: this.data_.outcome.save });
  }

  private restart(): void {
    const grace = this.data_.outcome.save.settings.graceMode;
    this.scene.start('PreHeist', { save: setGraceMode(newCampaign(Date.now() % 1_000_000), grace) });
  }
}
