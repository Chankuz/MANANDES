import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';

// Phase 0 scaffold. C-01 owns refining scaling/resize behaviour.
export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  pixelArt: true,
  backgroundColor: '#0b0b1a',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [BootScene],
});
