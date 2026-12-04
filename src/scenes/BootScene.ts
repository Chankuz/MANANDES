import Phaser from 'phaser';
import { loadContentPack } from '../content';

/** Validates content once (throws early with every problem listed), then hands over. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    loadContentPack();
    this.scene.start('RoomPreview');
  }
}
