import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { Branch } from '../src/botanical/architecture.ts';

// The existing Vite sources use extensionless relative TypeScript imports.
const hook = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith('.') && !/\.\w+$/.test(specifier) ? specifier + '.ts' : specifier, context);
  }
});
const { createDailySpec } = await import('../src/spec.ts');
const { planBranches } = await import('../src/botanical/architecture.ts');
const { buildBotanicalBouquet, endFrame } = await import('../src/botanical/bouquet.ts');
const { resolveQuality } = await import('../src/quality.ts');
const { validateLeafOwnership } = await import('../src/plantOwnership.ts');
hook.deregister();

const date = '2026-12-20';
const themes = ['hillside-wild', 'fairy-violet', 'dewberry-morning'];
const dates = ['2026-07-07', '2026-07-11', '2026-07-13', '2026-07-16', date];

test('all primary stems pass through the binding, and every offshoot starts on its parent', () => {
  for (const day of dates) {
    for (const theme of [...themes, 'random']) {
      const spec = createDailySpec(day, day, theme);
      for (const density of ['low', 'medium', 'high'] as const) {
        const stems = planBranches(spec, density);
        const seen = new Map<string, Branch>();
        for (const stem of stems) {
          assert.ok(!seen.has(stem.stemId));
          const { curvePoints: points, parent } = stem;
          if (parent) {
            const start = seen.get(parent.stemId)!.curvePoints[parent.node];
            assert.ok(points[0].distanceTo(start) < 1e-8);
          } else {
            assert.equal(points[1].y, -0.73);
            assert.ok(Math.hypot(points[1].x, points[1].z) <= 0.086001);
            assert.ok(points[0].y < points[1].y);
          }
          if (stem.bloom) {
            const pose = endFrame(stem);
            assert.ok(Math.abs(pose.determinant() - 1) < 1e-6, stem.stemId);
            assert.deepEqual(pose.elements.slice(12,15), points.at(-1)!.toArray());
          }
          seen.set(stem.stemId,stem);
        }
        assert.ok(new Set(stems.map(s => s.bloom?.form).filter(Boolean)).size >= 9);
      }
    }
  }
});

test('a given seed reproduces the same skeleton, and changing the seed changes it', () => {
  const spec = createDailySpec(date,date);
  const sample = () => planBranches(spec,'high');
  const original = sample();
  assert.deepEqual(original, sample());
  assert.notDeepEqual(original[0].curvePoints, planBranches({...spec,seed:'different'},'high')[0].curvePoints);
  const noFoliage = planBranches({...spec, leafDensity: 0}, 'high');
  assert.deepEqual(noFoliage, original.filter(stem => stem.source !== 'temporary-legacy'));
});

for (const theme of themes) {
  test(theme + ' has attached leaves, finite surfaces and one matching pose per flowering tip', () => {
    const spec = createDailySpec(date,date,theme);
    const model = buildBotanicalBouquet(spec, resolveQuality('high','high'));
    const { object, leaves, flowerRecords, stems } = model;
    assert.ok(leaves.length > 0);
    for (const [kind, errors] of Object.entries(validateLeafOwnership(stems,leaves))) assert.equal(errors,0,kind);
    const flowering = stems.filter(stem => stem.bloom);
    assert.equal(flowering.length,flowerRecords.length);
    flowerRecords.forEach((record,i) => {
      assert.deepEqual(record.matrix.slice(12,15),flowering[i].curvePoints.at(-1)!.toArray());
    });
    const byId = new Map(stems.map(s => [s.stemId,s]));
    for (const leaf of leaves) {
      const branch = byId.get(leaf.stemId)!;
      assert.equal(leaf.foliageProfile,branch.foliageProfile);
      assert.equal(leaf.leafArrangement,branch.leafArrangement);
      if (branch.source === 'realistic-flower') assert.equal(branch.plantMemberId,'narcissus');
      else assert.deepEqual(leaf.nodePosition,branch.curvePoints[leaf.nodeIndex].toArray());
    }
    for (const layer of ['stems','leaves','flowers']) assert.ok(object.getObjectByName(layer));
    object.traverse(node => {
      if (!('geometry' in node)) return;
      for (const attr of Object.values((node as import('three').Mesh).geometry.attributes)) {
        assert.ok(attr.array.every(Number.isFinite));
      }
    });
  });
}
