import { describe, expect, it } from 'vitest';
import { newHeist, step } from '../../../src/core';
import type { Entity, GameEvent, GameState } from '../../../src/core/types';
import { opts } from '../helpers';
import { buildPack, enemyDef, noiseRule } from './fixtures';

const guards = (s: GameState): Entity[] => Object.values(s.entities).filter((e) => e.kind === 'enemy');
const chickens = (s: GameState): Entity[] => Object.values(s.entities).filter((e) => e.kind === 'animal');
const fired = (events: GameEvent[], ruleId: string) => events.filter((e) => e.kind === 'ruleFired' && e.ruleId === ruleId);

// Player (1,1). Releasing chickens at (3,2) puts them on (3,2), (3,1), (4,2) — all ≤ 3 from the
// guard at (5,3), inside hearing range 4.
const NEAR = ['#########', '#P......#', '#.......#', '#....g..#', '#########'];
const release = { kind: 'useTool', slot: 0, target: { x: 3, y: 2 } } as const;

describe('noiseDrawsGuards (onNoise → investigate)', () => {
  it('fires in range: the guard turns suspicious and announces an investigate intent during the player turn', () => {
    const pack = buildPack({ rows: NEAR });
    const s0 = newHeist(pack, opts(1));
    const g = guards(s0)[0]!;
    const { state, events } = step(s0, release, pack);

    expect(chickens(state).map((c) => c.pos)).toEqual([{ x: 3, y: 2 }, { x: 3, y: 1 }, { x: 4, y: 2 }]);
    expect(events.filter((e) => e.kind === 'noise')).toHaveLength(3);
    const ruleEvents = fired(events, 'noiseDrawsGuards');
    expect(ruleEvents).toHaveLength(1); // three noises, one guard: deduped to one investigate
    expect(ruleEvents[0]).toMatchObject({ targetId: g.id, sourceId: chickens(state)[0]!.id });

    const after = state.entities[g.id]!;
    expect(after.awareness).toBe('suspicious');
    expect(after.intent?.kind).toBe('investigate');
    const intent = after.intent as Extract<Entity['intent'], { kind: 'investigate' }>;
    expect(intent.target).toEqual({ x: 3, y: 2 });
    expect(intent.path).toHaveLength(2);
    expect(events).toContainEqual({ kind: 'awarenessChanged', entityId: g.id, from: 'unaware', to: 'suspicious' });
    expect(events.filter((e) => e.kind === 'intentChanged').at(-1)).toEqual({ kind: 'intentChanged', entityId: g.id, intent: after.intent });
    // ruleFired comes before the effects it caused
    const iFired = events.findIndex((e) => e.kind === 'ruleFired');
    expect(iFired).toBeLessThan(events.findIndex((e) => e.kind === 'awarenessChanged'));
  });

  it('the enemy phase walks exactly the announced investigate path', () => {
    const pack = buildPack({ rows: NEAR });
    const s1 = step(newHeist(pack, opts(1)), release, pack).state;
    const g = guards(s1)[0]!;
    const path = (g.intent as Extract<Entity['intent'], { kind: 'investigate' }>).path;
    const { state, events } = step(s1, { kind: 'endTurn' }, pack);
    const moves = events.filter((e) => e.kind === 'moved' && e.entityId === g.id).map((e) => (e.kind === 'moved' ? e.to : null));
    expect(moves).toEqual(path);
    expect(state.entities[g.id]!.pos).toEqual(path.at(-1));
  });

  it('does not fire out of hearing range (enemy hearingRange caps the noise radius)', () => {
    const deaf = enemyDef('testDeafGuard', { hearingRange: 1 });
    const pack = buildPack({ rows: NEAR.map((r) => r.replace('g', 'd')), legend: { d: { tile: 'floor', spawn: 'testDeafGuard' } }, enemies: [deaf] });
    const { state, events } = step(newHeist(pack, opts(1)), release, pack);
    expect(fired(events, 'noiseDrawsGuards')).toEqual([]);
    expect(guards(state)[0]!.awareness).toBe('unaware');
    expect(guards(state)[0]!.intent?.kind).toBe('move');
  });

  it('does not fire beyond the noise radius', () => {
    // guard at (9,3): nearest chicken (4,2) is 6 away > radius 4
    const far = ['###########', '#P........#', '#.........#', '#........g#', '###########'];
    const pack = buildPack({ rows: far });
    const { events } = step(newHeist(pack, opts(1)), release, pack);
    expect(events.filter((e) => e.kind === 'noise')).toHaveLength(3);
    expect(fired(events, 'noiseDrawsGuards')).toEqual([]);
  });

  it('does not fire on non-guards', () => {
    const clerk = enemyDef('testClerk', { tags: ['staff'], behaviour: 'stationaryAlarm', speed: 0 });
    const pack = buildPack({ rows: NEAR.map((r) => r.replace('g', 'x')), legend: { x: { tile: 'floor', spawn: 'testClerk' } }, enemies: [clerk] });
    const { state, events } = step(newHeist(pack, opts(1)), release, pack);
    expect(fired(events, 'noiseDrawsGuards')).toEqual([]);
    expect(guards(state)[0]!.awareness).toBe('unaware');
  });

  it('chickens keep clucking each enemy phase and can re-draw a guard', () => {
    const pack = buildPack({ rows: NEAR });
    const s1 = step(newHeist(pack, opts(1)), release, pack).state;
    const { events } = step(s1, { kind: 'endTurn' }, pack);
    expect(events.filter((e) => e.kind === 'noise')).toHaveLength(3);
  });
});

describe('rule ordering, dedupe and nullify (CONTRACTS §7)', () => {
  it('same effect on the same entity in one step is applied once: highest priority wins', () => {
    const pack = buildPack({ rows: NEAR, rules: [noiseRule('lowRule', 5), noiseRule('highRule', 10)] });
    const { events } = step(newHeist(pack, opts(1)), release, pack);
    expect(fired(events, 'highRule')).toHaveLength(1);
    expect(fired(events, 'lowRule')).toEqual([]);
    expect(events.filter((e) => e.kind === 'awarenessChanged')).toHaveLength(1);
  });

  it('on a priority tie the rule listed first in rules.json wins', () => {
    const pack = buildPack({ rows: NEAR, rules: [noiseRule('firstRule', 10), noiseRule('secondRule', 10)] });
    const { events } = step(newHeist(pack, opts(1)), release, pack);
    expect(fired(events, 'firstRule')).toHaveLength(1);
    expect(fired(events, 'secondRule')).toEqual([]);
  });

  it('a higher-priority nullify cancels lower-priority rules for the same pair', () => {
    const blocker = noiseRule('nullifyRule', 50, { then: [{ kind: 'nullify' }] });
    const pack = buildPack({ rows: NEAR, rules: [noiseRule('investigateRule', 10), blocker] });
    const { state, events } = step(newHeist(pack, opts(1)), release, pack);
    expect(fired(events, 'investigateRule')).toEqual([]);
    expect(fired(events, 'nullifyRule').length).toBeGreaterThan(0);
    expect(guards(state)[0]!.awareness).toBe('unaware');
  });

  it('targetAwareness filters targets', () => {
    const onlyAlert = noiseRule('alertOnly', 10, { when: { source: { any: ['noise'] }, target: { all: ['guard'] }, targetAwareness: ['alert'] } });
    const pack = buildPack({ rows: NEAR, rules: [onlyAlert] });
    const { events } = step(newHeist(pack, opts(1)), release, pack);
    expect(fired(events, 'alertOnly')).toEqual([]);
  });
});

describe('investigating guards', () => {
  it('walk to the noise, give up (unaware) and return to their patrol', () => {
    // the player is sealed in a walled pocket at (1,1): never seen, never reachable
    const pack = buildPack({ rows: ['#########', '#P#.....#', '###.....#', '#...g...#', '#########'] });
    let s = newHeist(pack, opts(1));
    const id = guards(s)[0]!.id;
    const route = guards(s)[0]!.patrol!;
    s = step(s, release, pack).state; // chickens on (3,2), (3,1), (4,2); chickens live 4 phases
    expect(s.entities[id]!.awareness).toBe('suspicious');
    let sawUnawareAgain = false;
    for (let i = 0; i < 12 && s.phase === 'player'; i++) {
      const { state, events } = step(s, { kind: 'endTurn' }, pack);
      if (events.some((e) => e.kind === 'awarenessChanged' && e.entityId === id && e.to === 'unaware')) sawUnawareAgain = true;
      s = state;
    }
    const g = s.entities[id]!;
    expect(sawUnawareAgain).toBe(true);
    expect(chickens(s)).toEqual([]);
    expect(g.awareness).toBe('unaware');
    expect(g.intent?.kind).toBe('move');
    expect(route.some((p) => p.x === g.pos.x && p.y === g.pos.y)).toBe(true);
  });
});
