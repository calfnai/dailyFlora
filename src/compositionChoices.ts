import type { DailyBouquetSpec } from './types';

export const combinations = /^[ABC-]{3}$/;

// A is the untouched control. A dash is a skipped question, never a vote for A.
export function varyComposition(base: DailyBouquetSpec, choices: string): DailyBouquetSpec {
  if (!combinations.test(choices)) throw new Error('Invalid comparison');
  if (base.special || !/[BC]/.test(choices)) return base;
  const [spacing, size, branches] = choices;
  const factor = (pick: string, less: number, more: number) => pick === 'B' ? less : pick === 'C' ? more : 1;
  const tuning = { ...base.compositionTuning };
  if (/[BC]/.test(spacing)) tuning.radialSpread = (tuning.radialSpread ?? 1) * factor(spacing, 0.82, 1.16);
  if (/[BC]/.test(size)) {
    tuning.roleScale = { ...tuning.roleScale, main: (tuning.roleScale?.main ?? 1) * factor(size, 0.72, 1.22) };
  }
  return {
    ...base,
    compositionTuning: tuning,
    branchDensity: base.branchDensity * factor(branches, 0.52, 1.62)
  };
}
