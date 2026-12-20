import { test } from 'node:test';
import assert from 'node:assert/strict';
import { varyComposition } from '../src/compositionChoices.ts';
import type { DailyBouquetSpec } from '../src/types.ts';

const base = {
  seed: '2026-12-20', theme: { id: 'fairy-violet' }, flowerPlan: { items: [] },
  compositionTuning: { radialSpread: 1.1, roleScale: { main: 0.9, secondary: 1.05 } },
  branchDensity: 1.2
} as unknown as DailyBouquetSpec;

test('the original, skipped comparisons and special editions keep the input unchanged', () => {
  assert.equal(varyComposition(base, '---'), base);
  assert.equal(varyComposition(base, 'A-A'), base);
  const special = { ...base, special: {} } as DailyBouquetSpec;
  assert.equal(varyComposition(special, 'CBC'), special);
  assert.throws(() => varyComposition(base, 'AXC'));
});

test('each study changes one setting relative to the same seed, preserving prior tuning', () => {
  const before = structuredClone(base);
  for (const a of '-ABC') for (const b of '-ABC') for (const c of '-ABC') {
    const variant = varyComposition(base, a+b+c);
    assert.equal(variant.flowerPlan, base.flowerPlan);
    assert.equal(variant.theme, base.theme);
    assert.deepEqual(variant, {
      ...base,
      branchDensity: 1.2 * (c === 'B' ? 0.52 : c === 'C' ? 1.62 : 1),
      compositionTuning: {
        radialSpread: 1.1 * (a === 'B' ? 0.82 : a === 'C' ? 1.16 : 1),
        roleScale: { main: 0.9 * (b === 'B' ? 0.72 : b === 'C' ? 1.22 : 1), secondary: 1.05 }
      }
    });
  }
  assert.deepEqual(base, before);
});
