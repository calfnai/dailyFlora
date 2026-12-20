import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import type { DailyBouquetSpec } from '../src/types.ts';

const hook = registerHooks({
  resolve(s, ctx, next) {
    return next(s.startsWith('.') && !/\.\w+$/.test(s) ? s + '.ts' : s, ctx);
  }
});
const { flowerBatches, structureFor } = await import('../src/dailyComposition.ts');
const { createSpikeFlower, spikeForms } = await import('../src/floraPrimitives.ts');
const { dailyCompanion } = await import('../src/flowerPlans.ts');
const { buildPrimitiveFlowers } = await import('../src/bouquetScene.ts');
const { createRealisticFlower, realisticFlowerDefinitions } = await import('../src/realisticFlowerForms.ts');
const { createDailySpec } = await import('../src/spec.ts');
const { resolveQuality } = await import('../src/quality.ts');
const { createSpecialSpec, specialReferences } = await import('../src/special.ts');
const { validateLeafOwnership } = await import('../src/plantOwnership.ts');
hook.deregister();

const quality = resolveQuality('high', 'high');
const complete = process.env.DAILYFLORA_REPLAY === '1';
const dates = complete
  ? Array.from({length: 190}, (_, i) => new Date(Date.UTC(2026, 5, 14 + i)).toISOString().slice(0, 10))
  : ['07-07', '07-11', '07-13', '07-16', '12-03', '12-17', '12-19', '12-20'].map(d => '2026-' + d);

function snapshot(spec: DailyBouquetSpec, mode: 'classic' | 'relations' | 'daily') {
  const { flowerRecords: flowers, object, stems, leaves, review } = buildPrimitiveFlowers(spec, quality, mode);
  const audit = validateLeafOwnership(stems, leaves);
  for (const [name, count] of Object.entries(audit)) assert.equal(count, 0, name + ' ' + spec.seed);
  const ids = flowers.map(f => f.flowerId);
  const centres = flowers.map(f => f.matrix.slice(12, 15).join());
  const daily = mode === 'daily' && !spec.special;
  let spikes = 0, gaps = 0;
  const profiles = new Set<string>();
  for (const [i, child] of object.children.entries()) {
    if (child.name !== 'SpikeFlower:connected-stem') continue;
    const spike = object.children[i-1];
    const tube = spike.children[0] as THREE.Mesh<THREE.TubeGeometry>;
    const connector = child as THREE.Mesh<THREE.TubeGeometry>;
    const base = tube.geometry.parameters.path.getPoint(0).applyMatrix4(spike.matrix);
    const tip = connector.geometry.parameters.path.getPoint(1);
    if (daily) {
      const stem = stems[i - spikes - 1];
      assert.equal(stem.hasConnector, true);
      assert.equal(stem.plantMemberId, spike.userData.spikeForm);
      profiles.add(spike.userData.spikeForm);
      assert.deepEqual(stem.curvePoints, (connector.geometry.parameters.path as THREE.CatmullRomCurve3).points);
    }
    spikes++;
    if (base.distanceTo(tip) > 1e-5) gaps++;
  }
  if ((mode === 'relations' || daily) && !spec.special) {
    assert.equal(new Set(ids).size, flowers.length);
    assert.equal(new Set(stems.map(s => s.stemId)).size, stems.length);
    assert.equal(new Set(leaves.map(l => l.leafId)).size, leaves.length);
    for (const [i, f] of flowers.entries()) {
      if (!daily && !f.flowerId.includes(':chamomile:')) continue;
      if (stems[i].hasConnector || stems[i].source !== 'realistic-flower') continue;
      const end = stems[i].curvePoints.at(-1)!;
      assert.equal(centres[i], end.toArray().join());
    }
  }
  if (daily) {
    assert.ok(review);
    for (const f of flowers) {
      assert.ok(f.matrix.every(Number.isFinite));
      assert.doesNotMatch(f.flowerId, /:(DiskFlower|OrbitalPulseFlower|OrchidButterflyFlower|FullHydrangeaCloud|FruitPodCluster|CallaCurledBract|DaturaTrumpetFlower):/);
    }
    for (const key of Object.keys(review.before) as (keyof typeof review.before)[]) {
      assert.ok(review.after[key] <= review.before[key], key + ' ' + spec.seed);
    }
  } else assert.equal(review, undefined);
  return { flowers, centres, spikes, gaps, profiles, review, dup: centres.length - new Set(centres).size,
    chamomile: ids.some(id => id.includes(':realistic-chamomile:')) };
}

test('the 16 standalone blooms lose only their long rear stem in the study', () => {
  const singles = realisticFlowerDefinitions.filter(d => ['face', 'layered', 'sculptural'].includes(d.category));
  assert.equal(singles.length, 16);
  for (const f of singles) {
    const full = createRealisticFlower(f, 'proof');
    const head = createRealisticFlower(f, 'proof', true);
    assert.equal(full.children.length, head.children.length + 1, f.id);
    const types = (group: THREE.Group) => group.children.map(c => (c as THREE.Mesh).geometry?.type);
    const filtered = types(full);
    const stem = filtered.lastIndexOf('CylinderGeometry');
    assert.ok(stem >= 0);
    filtered.splice(stem, 1);
    assert.deepEqual(types(head), filtered);
  }
});

test('all four special bouquets bypass the study', () => {
  for (const reference of Object.values(specialReferences)) {
    const spec = createSpecialSpec(reference);
    const control = snapshot(spec, 'classic');
    assert.deepEqual(control, snapshot(spec, 'relations'));
    assert.deepEqual(control, snapshot(spec, 'daily'));
    assert.equal(structureFor(spec, quality, 'daily'), 'classic');
  }
});

test('replay default date seeds through the actual high quality generator', () => {
  const totals = { days: dates.length, slots: 0, stackedDays: 0, coincident: 0, spikes: 0, missedBases: 0, chamomileBefore: 0, chamomileAfter: 0 };
  for (const day of dates) {
    const spec = createDailySpec(day, day);
    const a = snapshot(spec, 'classic'), b = snapshot(spec, 'relations');
    assert.equal(a.flowers.length, b.flowers.length, day);
    assert.equal(b.dup, 0, day);
    assert.equal(a.spikes, b.spikes, day);
    assert.equal(b.gaps, 0, day);
    for (const [i, f] of a.flowers.entries()) {
      if (!/:(chamomile|cosmos):/.test(f.flowerId)) {
        assert.equal(f.flowerId, b.flowers[i].flowerId);
        assert.equal(a.centres[i], b.centres[i], day + ' ' + f.flowerId);
      }
    }
    totals.slots += a.flowers.length;
    totals.stackedDays += Number(a.dup > 0);
    totals.coincident += a.dup;
    totals.spikes += a.spikes;
    totals.missedBases += a.gaps;
    totals.chamomileBefore += Number(a.chamomile);
    totals.chamomileAfter += Number(b.chamomile);
  }
  console.log(totals);
});

test('placements and face normals are reproducible and do not all face the viewer', () => {
  const spec = createDailySpec('2026-12-20','2026-12-20');
  const a = snapshot(spec, 'relations');
  assert.deepEqual(a, snapshot(spec, 'relations'));
  const faces = a.flowers.filter(f => f.flowerId.includes(':realistic-chamomile:'));
  const directions = faces.map(f => new THREE.Vector3().fromArray(f.matrix,8).normalize());
  assert.ok(directions.some(d=>d.z<0) && directions.some(d=>d.z>0));
  assert.ok(directions.some(d=>d.x<0) && directions.some(d=>d.x>0));
});


test('select the generator per date and render quality, including archive navigation and manual seeds', () => {
  for (const day of ['2026-07-07', '2026-07-11', '2026-07-13', '2026-07-16', '2026-12-19', '2026-12-20', '2027-01-01']) {
    for (const seed of [day, 'saved-seed']) {
      const spec = createDailySpec(day, seed);
      assert.equal(structureFor(spec, quality, null), day < '2026-12-20' ? 'classic' : 'daily');
      assert.equal(structureFor(spec, quality, 'classic'), 'classic');
      assert.equal(structureFor(spec, quality, 'relations'), 'relations');
      for (const render of ['medium', 'low'] as const) {
        assert.equal(structureFor(spec, resolveQuality('high', render), null), 'classic');
      }
    }
  }
});

test('split within one existing role, never add slots or mutate a shared plan', () => {
  for (const day of dates) {
    const spec = createDailySpec(day, day);
    const saved = structuredClone(spec.flowerPlan);
    const extra = dailyCompanion(spec.flowerPlan, spec.theme, spec.seed);
    for (const count of [64, 97, 186]) {
      const a = flowerBatches(spec, count, false), b = flowerBatches(spec, count, true);
      const amounts = (rows: typeof a) => rows.reduce((totals, { batch, batchCount }) => {
        assert.ok(batchCount > 0);
        totals[batch.role] = (totals[batch.role] ?? 0) + batchCount;
        return totals;
      }, {} as Record<string, number>);
      assert.deepEqual(amounts(a), amounts(b));
      assert.equal(b.reduce((sum, row) => sum + row.batchCount, 0), count);
      if (extra) assert.ok(b.some(({ batch }) => batch.typeId === extra.item.typeId));
    }
    assert.deepEqual(spec.flowerPlan, saved);
  }
});

test('a common seed gives three different spike silhouettes, without changing their root connection', () => {
  const lengths = new Map<string, number>();
  for (const spikeForm of spikeForms) {
    const group = createSpikeFlower({ seed: 'spike-height', position: new THREE.Vector3(), scale: 1,
      colorPalette: ['#abcdef'], openness: 0.8, density: 1, curvature: 0.86, role: 'line', spikeForm });
    const path = (group.children[0] as THREE.Mesh<THREE.TubeGeometry>).geometry.parameters.path;
    assert.deepEqual(group.userData.spikeBase, path.getPoint(0).toArray());
    lengths.set(spikeForm, path.getLength());
  }
  assert.ok(lengths.get('liatris')! > lengths.get('snapdragon')!);
  assert.ok(lengths.get('snapdragon')! > lengths.get('hyacinth')!);
});

test('review full daily geometry from eight sides and above, including forced replays of old dates', () => {
  const stats = { days: dates.length, slots: 0, spikes: 0, changedDays: 0, moved: 0, close: [0,0],
    same: [0,0], projected: [0,0], main: [0,0] };
  const forms = new Set<string>();
  const companions = new Set<string>();
  for (const day of dates) {
    const spec = createDailySpec(day, day);
    const result = snapshot(spec, 'daily');
    const companion = dailyCompanion(spec.flowerPlan, spec.theme, spec.seed);
    if (companion) {
      companions.add(companion.item.typeId);
      const id = companion.item.typeId;
      const matches = result.flowers.filter(f => f.flowerId.includes(':realistic-' + id + ':'));
      assert.ok(matches.length > 0);
      assert.ok(matches.every(f => f.flowerId.includes(':' + id + ':')), 'repeated renderer ' + day);
    }
    result.profiles.forEach(f => forms.add(f));
    assert.equal(result.dup, 0, day);
    assert.equal(result.gaps, 0, day);
    const { before, after, moved } = result.review!;
    stats.changedDays += Number(moved > 0);
    stats.slots += result.flowers.length;
    stats.spikes += result.spikes;
    stats.moved += moved;
    for (const [i, review] of [before, after].entries()) {
      stats.close[i] += review.closePairs;
      stats.same[i] += review.closeSameForm;
      stats.projected[i] += review.projectedOverlaps;
      stats.main[i] += review.projectedMainOverlaps;
    }
    if (day === '2026-12-20') assert.deepEqual(snapshot(spec, 'daily'), result);
  }
  assert.deepEqual([...forms].sort(), ['hyacinth', 'liatris', 'snapdragon']);
  assert.ok(stats.changedDays > dates.length / 2);
  if (complete) assert.equal(companions.size, 7);
  console.log('Companions', [...companions].sort());
  for (const [before, after] of [stats.close, stats.same, stats.projected, stats.main]) assert.ok(after < before);
  console.log(stats);
});
