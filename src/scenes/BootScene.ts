import Phaser from 'phaser';
import { loadContentPack } from '../content';
import { urlSeed } from './loadout';

/** Validates content once (throws early with every problem listed), then routes to the first scene. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    loadContentPack();
    // ?seed=N jumps straight into a quick heist (bug reports, e2e); otherwise the campaign title
    this.scene.start(urlSeed() ? 'Game' : 'Title');
  }
}
