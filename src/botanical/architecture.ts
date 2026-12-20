import { CubicBezierCurve3, Vector3 } from 'three';
import { createRng } from '../random';
import { foliageProfileForPlantMember, temporaryLegacyFoliageProfile, type PlantStemInstance } from '../plantOwnership';
import type { DailyBouquetSpec, DensityName } from '../types';

export type Habit = 'meadow' | 'spire' | 'cascade';
export type Form = 'cosmos' | 'anemone' | 'chamomile' | 'ranunculus' | 'dahlia' | 'tulip' |
  'narcissus' | 'bell' | 'umbel' | 'berry' | 'bud';
export const flowerLabels: Partial<Record<Form, string>> = {
  cosmos: '波斯菊', anemone: '银莲花', ranunculus: '花毛茛', dahlia: '大丽花',
  tulip: '郁金香', narcissus: '洋水仙', chamomile: '洋甘菊'
};

export interface Bloom {
  form: Form;
  radius: number;
  color: string;
  openness: number;
  roll: number;
}
export interface Branch extends PlantStemInstance {
  curvePoints: Vector3[];
  parent?: { stemId: string; node: number };
  thickness: number;
  primary: boolean;
  bloom?: Bloom;
}

const V = Vector3;
const tau = 2 * Math.PI;
const turn = 2.39996323;
const radial = (angle: number, radius: number, y = 0) => new V(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
const tint = {
  meadow: ['#ff8372', '#ffb796', '#ffd04c', '#ff6795', '#fff0c7', '#9dc8ff', '#ff6558'],
  spire: ['#9e88fc', '#c995f3', '#ffb5ce', '#819bff', '#fff1d8', '#ef779f', '#ab9cff'],
  cascade: ['#ff8aaf', '#fab396', '#f5628a', '#ffc392', '#fff4dc', '#e18caf', '#ffae81']
};
export function habitFor(spec: DailyBouquetSpec): Habit {
  if (['fairy-violet', 'starry-night', 'moon-white'].includes(spec.theme.id)) return 'spire';
  if (['dewberry-morning', 'lychee-garden-rainbow'].includes(spec.theme.id)) return 'cascade';
  return 'meadow';
}

// Main stems share a binding plane. Child stems store an actual vertex on the
// parent's polyline, so drawing the cut stems, flower necks and leaves never
// requires an independent scatter pass.
export function planBranches(spec: DailyBouquetSpec, density: DensityName, habit = habitFor(spec)) {
  const key = [spec.seed, spec.theme.id, spec.flowerPlan.id, habit].join(':');
  const rng = createRng(key + ':framework');
  const branches: Branch[] = [];
  const tieY = -0.73;
  const phase = rng.range(0, tau);
  const mirror = rng.sign();
  const scale = { low: 0.76, medium: 0.9, high: 1 }[density];
  const count = (n: number) => Math.round(n * scale);
  const palette = tint[habit].slice();
  palette[1] = rng.pick(spec.theme.palette);
  const side = habit === 'cascade' ? 1.17 : habit === 'spire' ? 0.82 : 1;
  const rise = habit === 'spire' ? 1.18 : habit === 'cascade' ? 0.92 : 1;
  const spread = side * (spec.compositionTuning?.radialSpread ?? 1);
  const slope = habit === 'cascade' ? 0.4 : habit === 'spire' ? 0.25 : 0.14;
  const mass = (angle: number, r: number, height: number) => {
    const p = radial(angle, r, height);
    p.y = 0.9 + (p.y - 0.9) * rise + p.x * slope;
    p.x = mirror * (p.x * spread + (p.y - 0.9) * spec.asymmetry);
    p.z *= 0.89;
    return p;
  };
  function grow(id: string, tip: Vector3, facing: Vector3, thickness: number, member: string,
    parent?: Branch, node = 0, foliage = false) {
    const random = createRng(key + ':branch:' + id);
    const root = parent ? parent.curvePoints[node] : radial(random.range(0, tau), Math.sqrt(random.value()) * 0.086, tieY);
    const chord = tip.clone().sub(root);
    const length = chord.length();
    const handle = root.clone().addScaledVector(chord, 0.34);
    if (!parent) {
      handle.x *= 0.60;
      handle.z *= 0.60;
      handle.y += 0.10;
    } else handle.y += length * 0.14;
    handle.add(radial(random.range(0, tau), length * random.range(0.02, 0.095)));
    const neck = tip.clone().addScaledVector(facing.clone().normalize(), -length * (parent ? 0.27 : 0.14));
    const points = new CubicBezierCurve3(root, handle, neck, tip).getPoints(parent ? 7 : 18);
    if (!parent) {
      const cut = root.clone().addScaledVector(root.clone().sub(handle), random.range(0.38, 0.61));
      cut.y = random.range(-1.17, -1.03);
      points.unshift(cut);
    }
    const stem: Branch = {
      stemId: id, plantMemberId: member, curvePoints: points, thickness, primary: false,
      source: foliage ? 'temporary-legacy' : 'realistic-flower',
      ...(foliage ? temporaryLegacyFoliageProfile : foliageProfileForPlantMember(member)),
      ...(parent && { parent: { stemId: parent.stemId, node } })
    };
    branches.push(stem);
    return stem;
  }
  function flower(stem: Branch, form: Form, radius: number, color: string, open = 1) {
    const random = createRng(key + ':bloom:' + stem.stemId);
    stem.bloom = { form, radius, color, openness: open * random.range(0.81, 1.08), roll: random.range(0, tau) };
  }

  // Vary head size and height together. Choose among several candidate sites
  // for each head by clearance in 3D, before constructing any of its petals.
  const occupied: { p: Vector3; radius: number }[] = [];
  const forms: Form[] = ['ranunculus', 'cosmos', 'anemone', 'dahlia', 'tulip', 'narcissus'];
  const featured = spec.flowerPlan.items.find(item => forms.some(form => form === item.typeId));
  if (featured) forms.unshift(featured.typeId as Form);
  const lead = rng.integer(0, forms.length - 1);
  const mainCount = count(17 * Math.min(1.15, Math.max(0.88, spec.flowerDensity)));
  const total = mainCount + count(16);
  for (let i = 0; i < total; i++) {
    const main = i < mainCount;
    const form: Form = main ? forms[(i + lead) % forms.length] :
      rng.pick(['cosmos', 'chamomile', 'cosmos', 'tulip', 'anemone'] as const);
    const radius = (main ? rng.range(0.172, 0.248) : rng.range(0.084, 0.155)) *
      (form === 'tulip' ? 0.89 : 1) * (main ? spec.compositionTuning?.roleScale?.main ?? 1 : 1);
    let best = -Infinity;
    let tip = new V();
    let angle = 0;
    for (let attempt = 0; attempt < 28; attempt++) {
      const a = phase + i * turn + rng.range(-0.6, 0.6);
      const r = main ? Math.sqrt(rng.value()) * 0.9 : rng.range(0.67, 1.23);
      const y = main ? rng.range(0.57, 1.55) - 0.34 * r : rng.range(0.30, 1.51);
      const p = mass(a, r, y);
      const clearance = Math.min(...occupied.map(o => o.p.distanceTo(p) / (o.radius + radius)), 1.45);
      if (clearance > best) { best = clearance; tip = p; angle = a; }
      if (clearance > 1.10) break;
    }
    occupied.push({ p: tip, radius });
    const dir = radial(angle + rng.range(-0.58, 0.58), 1, rng.range(0.22, 1.1) + (tip.y - 0.84) * 0.52);
    dir.x *= mirror;
    if (form === 'tulip') dir.y += 0.95;
    const stem = grow('head-' + i, tip, dir, main ? 0.012 : 0.008, form);
    stem.primary = true;
    const color = form === 'chamomile' ? '#fff9da' : form === 'narcissus' ? '#fff5c9' : rng.pick(palette);
    flower(stem, form, radius, color);
  }

  // A few rising racemes. Their terminal buds and open lower bells share
  // the same curved axis, with a different internode rhythm on each stem.
  const spikes = Math.max(2, Math.round((habit === 'spire' ? 6 : habit === 'cascade' ? 3 : 4) *
    (spec.compositionTuning?.roleShare?.line ?? 1)));
  for (let i = 0; i < spikes; i++) {
    const a = phase + i * turn;
    const tip = mass(a, i ? rng.range(0.65, 1.22) : 0.48, 2.17 - i * 0.146 + rng.range(-0.10, 0.07));
    tip.y = Math.min(2.32, tip.y + (spec.compositionTuning?.spikeAnchorLift ?? 0));
    const spine = grow('spire-' + i, tip, new V(tip.x * 0.48, 1.2, tip.z * 0.6), 0.0085, 'SpikeFlower');
    const color = rng.pick(habit === 'spire' ? ['#ae9bff','#899bea','#f4ceff'] : ['#a7c8fb','#fff2c1','#ffc0b2']);
    flower(spine, 'bud', 0.025, '#bbd979');
    const n = rng.integer(9, 16);
    const first = 19 - Math.round((19 - rng.integer(11, 14)) * (spec.compositionTuning?.spikeScale ?? 1));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const node = first + Math.floor((19 - first) * t);
      const dir = radial(a + k * turn, 1 - t * 0.58, 0.25 + t * 0.88);
      const end = spine.curvePoints[node].clone().addScaledVector(dir, rng.range(0.066, 0.105));
      const pedicel = grow(spine.stemId + '-' + k, end, dir, 0.0031, 'SpikeFlower', spine, node);
      flower(pedicel, t > 0.82 ? 'bud' : 'bell', (0.077 - t * 0.044) * rng.range(0.77, 1.16), color, 1 - t * 0.5);
    }
  }

  // Branched umbels, hanging berries and daisies alternate around the shoulders.
  const sprays = count(habit === 'meadow' ? 30 : 23);
  for (let i = 0; i < sprays; i++) {
    const a = phase + i * turn;
    const style = i % 5 === 1 ? 'berry' : i % 3 === 0 ? 'chamomile' : 'umbel';
    const trailing = habit === 'cascade' && i % 5 === 1;
    const tip = trailing
      ? new V(-mirror * rng.range(1.08, 1.59), rng.range(-0.05, 0.52), Math.sin(a) * 0.68)
      : mass(a, rng.range(0.41, 1.14), i % 4 === 2 ? rng.range(1.22, 1.76) : rng.range(0.38, 1.15));
    const dir = new V(tip.x * 0.64, trailing ? -1 : 0.98, tip.z * 0.64).normalize();
    const stem = grow('spray-' + i, tip, dir, 0.006, style);
    const color = style === 'berry' ? rng.pick(habit === 'spire' ? ['#7f6ac1','#965796','#b1bf66','#8e4c86'] : ['#ef5e63','#f7ad47','#bbcc61','#974b79']) :
      style === 'chamomile' ? '#fffbe4' : rng.pick(['#f9f2da','#ffffef','#a9c5ff','#ffdf94',palette[3]]);
    const size = style === 'berry' ? 0.044 : style === 'chamomile' ? 0.086 : 0.037;
    flower(stem, style, size, color);
    const forks = rng.integer(4, 7);
    for (let j = 0; j < forks; j++) {
      const node = 14 + j % 5;
      const spreadDir = radial(a + turn * j, rng.range(0.08, 0.25), rng.range(-0.09, 0.10));
      const end = tip.clone().lerp(stem.curvePoints[node], 0.45).add(spreadDir);
      const face = dir.clone().addScaledVector(spreadDir, 3).normalize();
      if (style === 'berry') face.y = -0.8;
      const child = grow(stem.stemId + '-' + j, end, face, 0.003, style, stem, node);
      flower(child, style, size * rng.range(0.62, 1.06), color);
      if (style !== 'umbel') continue;
      for (let k = 0; k < 3; k++) {
        const point = end.clone().add(radial(turn * k + j, rng.range(0.042, 0.098), rng.range(-0.054, 0.062)));
        const sub = grow(child.stemId + '-' + k, point, face, 0.0019, style, child, 4 + k);
        flower(sub, 'umbel', rng.range(0.016, 0.030), color);
      }
    }
  }

  // Foliage is a separate cut material. Never lend it to unconfirmed species.
  const greens = createRng(key + ':greens');
  for (let i = 0; i < count(17 * spec.leafDensity); i++) {
    const a = i * turn + phase;
    const tip = mass(a, greens.range(0.83, 1.29), i % 4 === 0 ? greens.range(1.26, 1.72) : greens.range(0.24, 0.85));
    grow('foliage-' + i, tip, new V(tip.x, 0.70, tip.z), 0.009, 'FoliageGrassBranch', undefined, 0, true);
  }
  routeAroundFlowers(branches);
  return branches;
}

// Reserve space for the disc and for the cup in front of the receptacle.
// Work from the binding plane outwards. A deflected fork carries its children
// with it and the terminal two points of a primary flower retain their pose.
function routeAroundFlowers(branches: Branch[]) {
  const primary = branches.filter(stem => stem.primary);
  const zones = primary.map(stem => {
    const path = stem.curvePoints;
    const tip = path[path.length - 1];
    const axis = tip.clone().sub(path[path.length - 2]).normalize();
    const { form, radius } = stem.bloom!;
    const depth = form === 'tulip' ? 0.85 : form === 'ranunculus' || form === 'dahlia' ? 0.52 : 0.24;
    return { stem, center: tip.clone().addScaledVector(axis, depth * radius), radius: radius * 1.15 };
  });
  const lookup = new Map(branches.map(stem => [stem.stemId, stem]));
  const delta = new V();
  for (const stem of branches) {
    const path = stem.curvePoints;
    if (stem.parent) {
      const parent = lookup.get(stem.parent.stemId)!;
      delta.copy(parent.curvePoints[stem.parent.node]).sub(path[0]);
      for (const point of path) point.add(delta);
    }
    const start = stem.parent ? 1 : 2;
    const limit = path.length - (stem.primary ? 2 : 0);
    const near = zones.filter(z => z.stem !== stem && path.some(p => p.distanceToSquared(z.center) < (z.radius + 0.21) ** 2));
    if (!near.length) continue;
    for (let pass = 0; pass < 5; pass++) {
      for (let i = start; i < limit; i++) {
        const p = path[i];
        if (pass && i < path.length - 1) {
          delta.lerpVectors(path[i - 1], path[i + 1], 0.5);
          p.lerp(delta, 0.48);
        }
        for (const z of near) {
          const r = z.radius + (i === path.length - 1 ? stem.bloom?.radius ?? 0 : 0);
          delta.copy(p).sub(z.center);
          if (delta.lengthSq() < r * r) p.copy(z.center).add(delta.setLength(r));
        }
      }
    }
  }
}
