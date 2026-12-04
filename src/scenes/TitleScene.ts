import Phaser from 'phaser';
import { SAMPLE_PROFILE_IDS, type SampleProfileId } from '../city';
import { loadContentPack } from '../content';
import type { ContentPack, SaveFile } from '../core/types';
import { Button } from '../ui/Button';
import { t } from '../ui/text';
import { canContinue, judgeCampaign, newCampaign, setGraceMode, store } from './campaign';
import { devHook } from './devHook';

const SAMPLE_KEYS: Record<SampleProfileId, string> = {
  sneaky: 'ui.sampleSneaky',
  chaotic: 'ui.sampleChaotic',
  greedy: 'ui.sampleGreedy',
};

/** New campaign / Continue, judge mode (3 sample dossiers) and the grace-mode toggle. */
export class TitleScene extends Phaser.Scene {
  private pack!: ContentPack;
  private save!: SaveFile;
  private graceButton!: Button;

  constructor() {
    super('Title');
  }

  create(): void {
    this.pack = loadContentPack();
    this.save = store.load(Date.now() % 1_000_000);
    const { width } = this.scale;
    const cx = Math.floor(width / 2);
    const hook = devHook();
    hook.scene = () => 'Title';
    hook.save = () => this.save;

    this.add.text(cx, 52, t(this.pack, 'ui.gameTitle'), { fontFamily: 'monospace', fontSize: '24px', color: '#ffd166' }).setOrigin(0.5);
    this.add
      .text(cx, 78, t(this.pack, 'ui.titleTagline'), { fontFamily: 'monospace', fontSize: '8px', color: '#8ecae6' })
      .setOrigin(0.5);

    new Button(this, cx, 116, t(this.pack, 'ui.titleNew'), () => this.newGame(), 180);
    const cont = new Button(this, cx, 138, t(this.pack, 'ui.titleContinue'), () => this.continueGame(), 180);
    cont.setEnabled(canContinue(this.save));
    if (canContinue(this.save)) {
      this.add
        .text(cx, 152, t(this.pack, 'ui.farmDebt', { debt: this.save.farmDebt }), { fontFamily: 'monospace', fontSize: '8px', color: '#6c7393' })
        .setOrigin(0.5, 0);
    }

    this.add
      .text(cx, 190, t(this.pack, 'ui.titleJudge'), { fontFamily: 'monospace', fontSize: '8px', color: '#e0e1dd' })
      .setOrigin(0.5);
    SAMPLE_PROFILE_IDS.forEach((id, i) => {
      new Button(this, cx + (i - 1) * 132, 212, t(this.pack, SAMPLE_KEYS[id]), () => this.judge(id), 124);
    });

    this.graceButton = new Button(this, cx, 256, '', () => this.toggleGrace(), 180);
    this.refreshGrace();

    this.input.keyboard?.on('keydown', (ev: KeyboardEvent) => {
      if (ev.code === 'KeyN') this.newGame();
      else if (ev.code === 'KeyC' && canContinue(this.save)) this.continueGame();
      else if (ev.code === 'KeyG') this.toggleGrace();
      else {
        const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(ev.code);
        const id = SAMPLE_PROFILE_IDS[i];
        if (id) this.judge(id);
      }
    });
  }

  private refreshGrace(): void {
    const state = t(this.pack, this.save.settings.graceMode ? 'ui.on' : 'ui.off');
    this.graceButton.setText(t(this.pack, 'ui.graceToggle', { state }));
  }

  private toggleGrace(): void {
    this.save = setGraceMode(this.save, !this.save.settings.graceMode);
    this.refreshGrace();
  }

  /** New campaigns keep the grace setting chosen here. */
  private newGame(): void {
    const grace = this.save.settings.graceMode;
    this.start(setGraceMode(newCampaign(Date.now() % 1_000_000), grace));
  }

  private continueGame(): void {
    this.start(this.save);
  }

  private judge(id: SampleProfileId): void {
    const grace = this.save.settings.graceMode;
    this.start(setGraceMode(judgeCampaign(id), grace));
  }

  private start(save: SaveFile): void {
    this.scene.start('PreHeist', { save });
  }
}
