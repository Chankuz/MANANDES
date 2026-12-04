/**
 * Detection (design: การตรวจจับและ heat). checkSight() runs after every tile the player walks,
 * after every player action and after each enemy acts. For every enemy that can see (sightTiles):
 *
 * - Player in the cone → 'spotted' (at most once per enemy per step) and stats.timesSpotted++.
 *   Heat rises by the enemy's heatOnSpot — except a stationaryAlarm (clerk), whose heat comes when
 *   its announced 'alarm' is pressed in the enemy phase. Awareness climbs one level per spotting:
 *   unaware → suspicious (investigate the player's tile) → alert (chase the player). Cameras
 *   ('rotate') and cleaner bots only raise heat. Changed intents are re-announced via ctx.replan / intentChanged.
 * - A decoy (scarecrow) in a guard's cone → the guard is lured to it for the decoy tool's
 *   `params.turns` ("stares it down"); the lure outranks chasing — the scarecrow always wins.
 */
import { investigate, lure } from '../rules/effects';
import type { StepCtx } from './ctx';
import { enemyDefOf } from './defs';
import { samePos } from './grid';
import { raiseHeat } from './heat';
import { sightTiles } from './sight';
import type { EnemyDef, Entity } from './types';
import { enemiesOf, playerEntity } from './world';

function spot(ctx: StepCtx, e: Entity, def: EnemyDef): void {
  const { s, events } = ctx;
  ctx.spotted.add(e.id);
  events.push({ kind: 'spotted', byId: e.id, targetId: s.player.entityId });
  s.stats.timesSpotted += 1;
  if (def.behaviour === 'rotate' || def.behaviour === 'cleaner') {
    raiseHeat(s, def.heatOnSpot, events);
    return;
  }
  if (def.behaviour === 'stationaryAlarm') {
    if (e.awareness !== 'alert') {
      events.push({ kind: 'awarenessChanged', entityId: e.id, from: e.awareness ?? 'unaware', to: 'alert' });
      e.awareness = 'alert';
    }
    ctx.replan.add(e.id);
    return;
  }
  raiseHeat(s, def.heatOnSpot, events);
  if (!e.awareness || e.awareness === 'unaware') {
    investigate(ctx, e, playerEntity(s).pos);
    return;
  }
  if (e.awareness === 'suspicious') {
    events.push({ kind: 'awarenessChanged', entityId: e.id, from: 'suspicious', to: 'alert' });
    e.awareness = 'alert';
  }
  ctx.replan.add(e.id);
}

export function checkSight(ctx: StepCtx): void {
  const { s, pack } = ctx;
  if (s.phase === 'won' || s.phase === 'lost') return;
  const player = playerEntity(s);
  const decoys = Object.values(s.entities).filter((d) => d.kind === 'object' && d.tags.includes('decoy'));
  for (const e of enemiesOf(s)) {
    const def = enemyDefOf(s, pack, e.defId);
    if (!def || def.sightRange <= 0) continue;
    const seen = sightTiles(s, pack, e.id);
    if (seen.length === 0) continue;
    const sees = (p: { x: number; y: number }) => seen.some((q) => samePos(q, p));

    if (e.tags.includes('guard')) {
      const current = e.statuses.find((st) => st.kind === 'lured')?.targetId;
      const decoy = decoys.find((d) => sees(d.pos));
      if (decoy && current !== decoy.id) {
        const turns = pack.tools.find((t) => t.id === decoy.defId)?.params?.turns ?? 3;
        lure(ctx, e, decoy, turns);
      }
    }
    if (!ctx.spotted.has(e.id) && sees(player.pos)) spot(ctx, e, def);
  }
}
