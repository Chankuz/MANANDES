import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { PreHeistScene } from './scenes/PreHeistScene';
import { SummaryScene } from './scenes/SummaryScene';
import { TitleScene } from './scenes/TitleScene';

export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

/** Largest whole-number multiple of the internal resolution that fits the window (min 1). */
export function integerZoom(windowW: number, windowH: number): number {
  return Math.max(1, Math.floor(Math.min(windowW / GAME_WIDTH, windowH / GAME_HEIGHT)));
}

// Scale.NONE + setZoom: the canvas stays 640×360 internally and is displayed at exactly k×.
// Centring is done by the flex container in index.html.
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  pixelArt: true,
  roundPixels: true,
  backgroundColor: '#0b0b1a',
  scale: {
    mode: Phaser.Scale.NONE,
    autoCenter: Phaser.Scale.NO_CENTER,
    zoom: integerZoom(window.innerWidth, window.innerHeight),
  },
  scene: [BootScene, TitleScene, PreHeistScene, GameScene, SummaryScene],
});

window.addEventListener('resize', () => {
  const k = integerZoom(window.innerWidth, window.innerHeight);
  if (game.scale.zoom !== k) game.scale.setZoom(k);
});
