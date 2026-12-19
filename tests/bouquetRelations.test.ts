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

function snapshot(spec: DailyBouquetSpec, mode: 'classic' | 'relations') {
  const { flowerRecords: flowers, object, stems, leaves } = buildPrimitiveFlowers(spec, quality, mode);
  const audit = validateLeafOwnership(stems, leaves);
  assert.equal(audit.orphanLeafCount + audit.detachedLeafNodeCount + audit.unresolvedGeneratedLeafCount, 0);
  const ids = flowers.map(f => f.flowerId);
  const centres = flowers.map(f => f.matrix.slice(12, 15).join());
  let spikes = 0, gaps = 0;
  for (const [i, child] of object.children.entries()) {
    if (child.name !== 'SpikeFlower:connected-stem') continue;
    const spike = object.children[i-1];
    const tube = spike.children[0] as THREE.Mesh<THREE.TubeGeometry>;
    const connector = child as THREE.Mesh<THREE.TubeGeometry>;
    const base = tube.geometry.parameters.path.getPoint(0).applyMatrix4(spike.matrix);
    const tip = connector.geometry.parameters.path.getPoint(1);
    spikes++;
    if (base.distanceTo(tip) > 1e-5) gaps++;
  }
  if (mode === 'relations' && !spec.special) {
    assert.equal(new Set(ids).size, flowers.length);
    assert.equal(new Set(stems.map(s => s.stemId)).size, stems.length);
    assert.equal(new Set(leaves.map(l => l.leafId)).size, leaves.length);
    for (const [i, f] of flowers.entries()) {
      if (!f.flowerId.includes(':chamomile:')) continue;
      const end = stems[i].curvePoints.at(-1)!;
      assert.equal(centres[i], end.toArray().join());
    }
  }
  return { flowers, centres, spikes, gaps, dup: centres.length - new Set(centres).size,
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
    assert.deepEqual(snapshot(spec, 'classic'), snapshot(spec, 'relations'));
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
