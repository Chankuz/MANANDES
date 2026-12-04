import Phaser from 'phaser';
import { loadContentPack } from '../content';
import { centeredOrigin, drawGrid, drawMarker, previewRoom } from '../render/tiles';

/** C-01 placeholder: draws the first room template as a static grid. Replaced by the heist scene in C-02. */
export class RoomPreviewScene extends Phaser.Scene {
  constructor() {
    super('RoomPreview');
  }

  create(): void {
    const pack = loadContentPack();
    const room = pack.rooms[0];
    if (!room) throw new Error('content pack has no rooms');

    const { grid, markers } = previewRoom(room, new Set(pack.enemies.map((e) => e.id)));
    const { width, height } = this.scale;
    const origin = centeredOrigin(grid, width, height);

    const g = this.add.graphics();
    drawGrid(g, grid, origin);
    for (const m of markers) drawMarker(g, m, origin);

    this.add.text(4, 4, `room: ${room.id}`, { fontFamily: 'monospace', fontSize: '8px', color: '#8ecae6' });
  }
}
