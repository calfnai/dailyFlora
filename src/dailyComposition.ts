import * as THREE from 'three';
import { createRng, hashString } from './random';
import { dailyCompanion } from './flowerPlans';
import type { DailyBouquetSpec, FlowerPlanItem, FlowerPlanRole, QualityProfile } from './types';

// Version by the bouquet's own date so revisiting a date, a favourite or a
// custom seed uses the same rules after midnight. Study pages opt in explicitly.
export function structureFor(spec: DailyBouquetSpec, quality: QualityProfile, request: string | null) {
  if (spec.special) return 'classic';
  if (request === 'botanical') return 'botanical';
  if (request === 'classic' || quality.renderName !== 'high') return 'classic';
  if (request === 'relations') return 'relations';
  return spec.dateLabel >= '2026-12-20' ? 'daily' : 'classic';
}

export function flowerBatches(spec: DailyBouquetSpec, count: number, daily: boolean) {
  const items = spec.flowerPlan.items;
  const shares = items.map(item => item.share * (spec.compositionTuning?.roleShare?.[item.role] ?? 1));
  const total = shares.reduce((a, b) => a + b, 0) || 1;
  const companion = daily ? dailyCompanion(spec.flowerPlan, spec.theme, spec.seed) : undefined;
  const batches: { batch: FlowerPlanItem; batchCount: number }[] = [];
  let remaining = count;
  items.forEach((batch, i) => {
    const n = i === items.length - 1 ? remaining : Math.max(1, Math.floor(count * (shares[i] / total)));
    remaining -= n;
    // Split after rounding. Even the last batch retains exactly its budget.
    if (companion?.source === batch && n > 1) {
      const split = Math.max(1, Math.round(n * companion.fraction));
      batches.push({ batch, batchCount: n - split }, { batch: companion.item, batchCount: split });
    } else {
      batches.push({ batch, batchCount: n });
    }
  });
  return batches;
}

export interface CompositionSlot {
  index: number;
  group: THREE.Group;
  radius: number;
  role: FlowerPlanRole;
  form: string;
}

// Two unequal shoulders and a shallow saddle, oriented in bouquet space.
// Keep the airy spray tips and lower, receding cluster layer independent.
export function silhouette(seed: string, planId: string) {
  const rng = createRng(`${seed}:silhouette:${planId}`);
  const angle = rng.range(0, Math.PI * 2);
  const along = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
  const across = new THREE.Vector3(-along.z, 0, along.x);
  const lift = rng.range(0.12, 0.28);
  const spread = rng.range(0.04, 0.12);
  return (p: THREE.Vector3, item: Pick<FlowerPlanItem, 'role'> & Partial<Pick<FlowerPlanItem, 'placement'>>) => {
    const u = p.dot(along), v = p.dot(across);
    const side = Math.tanh(u * 1.4);
    const shoulder = 0.5 + 0.5 * side;
    const edge = Math.min(1, Math.hypot(u, v));
    const weight = item.role === 'line' ? 1 : item.role === 'fruit' ? 0.35 : 0.76;
    const rise = side * lift + edge * 0.065 - (1 - edge) * 0.09;
    // The longer, lower side balances the higher shoulder. Leave some
    // flowers behind the waist rather than flattening them into a fan.
    p.addScaledVector(along, weight * u * (1 - shoulder) * spread)
      .addScaledVector(across, -weight * v * spread * 0.45);
    p.y += weight * rise * THREE.MathUtils.smoothstep(p.y, -0.45, 0.75);
    if (item.role === 'cluster') p.y -= 0.055;
    if (item.placement === 'center') {
      p.addScaledVector(along, 0.24 * side).addScaledVector(across, 0.09 * Math.tanh(v * 2));
    }
    // A low outer flower drops a second time in projection as it passes
    // the camera. Lift it gradually, leaving room for a stem below it.
    const radius = Math.hypot(p.x, p.z);
    if (radius > 1.5) {
      const reach = item.role === 'main' || item.role === 'secondary' ? 0.34 : 0.46;
      const scale = (1.5 + reach * Math.tanh((radius - 1.5) / reach)) / radius;
      p.x *= scale;
      p.z *= scale;
    }
    const floor = lowestBloom(p, item.role);
    p.y = floor + 0.16 * Math.log1p(Math.exp((p.y - floor) / 0.16));
  };
}

function lowestBloom(p: THREE.Vector3, role: FlowerPlanRole) {
  const base = role === 'cluster' ? -0.06 : role === 'line' ? -0.08 : 0.055;
  return base + Math.hypot(p.x, p.z) * (role === 'line' ? 0.21 : 0.28);
}

// Budget the visible area of dense, layered blooms per batch. This changes
// placement scale, never the approved number or geometry of individual petals.
export function bloomScale(batch: FlowerPlanItem, count: number, form: string, seed: string) {
  const rhythm = createRng(seed);
  if (batch.role === 'filler') return rhythm.range(0.76, 1.01);
  if ((batch.role !== 'main' && batch.role !== 'secondary') || form === 'SpikeFlower') return 1;
  const layered = batch.typeId === 'rose' || batch.typeId === 'dahlia' || batch.typeId === 'ranunculus';
  const area = layered ? THREE.MathUtils.clamp(Math.sqrt(11 / count), 0.58, 0.84) : 1;
  return area * (rhythm.value() < 0.32 ? 1 : rhythm.range(0.68, 0.91));
}

// Keep independent greenery just under an outer bloom. Choose the nearest
// unclaimed flank in 3D and avoid crossing another large head with the spray.
// There is no new leaf assignment to the flower itself.
export function foliageSupports(slots: CompositionSlot[], tie: THREE.Vector3) {
  const heads = slots.filter(({ role }) => role === 'main' || role === 'secondary' || role === 'filler');
  const available = new Set(heads.filter(({ group: { position: p } }) => Math.hypot(p.x, p.z) > 0.68));
  return (p: THREE.Vector3) => {
    let selected: CompositionSlot | undefined;
    const best = p.clone();
    let distance = 1.15;
    for (const head of available) {
      const target = head.group.position.clone();
      const direction = target.clone().sub(tie).normalize();
      target.addScaledVector(direction, -head.radius - 0.21);
      target.y -= 0.09;
      const d = p.distanceToSquared(target);
      if (d >= distance || heads.some(other => other !== head &&
          other.group.position.distanceToSquared(target) < (other.radius + 0.1) ** 2)) continue;
      best.copy(target);
      selected = head;
      distance = d;
    }
    if (selected) {
      available.delete(selected);
      p.copy(best);
    }
  };
}

// Work on proxies, never a second set of meshes. Coordinates are in the
// bouquet's frame, including the initial rotation seen on the homepage.
function cameras(seed: string) {
  const start = -(hashString(seed) % 628) / 100;
  return Array.from({ length: 9 }, (_, i) => {
    const yaw = start + i * Math.PI / 4;
    const pitch = i === 8 ? 1.32 : i === 2 ? 0.38 : 0.34;
    const normal = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - pitch, yaw);
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    return { right, up: normal.clone().cross(right), normal };
  });
}

type BloomProxy = {
  slot: CompositionSlot;
  position: THREE.Vector3;
  screens: Float64Array;
};

function project(target: BloomProxy, views: ReturnType<typeof cameras>) {
  const p = target.position;
  for (let i = 0; i < views.length; i++) {
    const { right, up, normal } = views[i];
    const magnification = 6.45 / (6.45 - p.dot(normal) + 0.7 * normal.y);
    target.screens[3 * i] = p.dot(right) * magnification;
    target.screens[3 * i + 1] = (p.dot(up) - 0.7 * up.y) * magnification;
    target.screens[3 * i + 2] = target.slot.radius * magnification;
  }
  return target;
}

export interface CompositionAudit {
  closePairs: number;
  closeSameForm: number;
  projectedOverlaps: number;
  projectedMainOverlaps: number;
}

function measure(a: BloomProxy, b: BloomProxy, audit?: CompositionAudit) {
  const same = a.slot.form === b.slot.form;
  const main = a.slot.role === 'main' || b.slot.role === 'main';
  const gap = a.slot.radius + b.slot.radius;
  const distance = a.position.distanceToSquared(b.position) / (gap * gap);
  const close = Math.max(0, 1 - distance / (same ? 1.12 : 0.84));
  if (audit && distance < 0.64) {
    audit.closePairs++;
    if (same) audit.closeSameForm++;
  }
  let projection = 0;
  for (let i = 0; i < a.screens.length; i += 3) {
    const x = a.screens[i] - b.screens[i];
    const y = a.screens[i + 1] - b.screens[i + 1];
    const radii = a.screens[i + 2] + b.screens[i + 2];
    const d2 = (x * x + y * y) / (radii * radii);
    if (audit && d2 < 0.16) {
      audit.projectedOverlaps++;
      if (main) audit.projectedMainOverlaps++;
    }
    // Allow partial overlap. Two centres covering each other across
    // several angles matters more than grazing petal edges in one view.
    const overlap = Math.max(0, 1 - d2 / 0.42);
    projection += overlap * overlap;
  }
  return (close * close * 7 + projection * (main ? 1.65 : 1)) * (same ? 1.35 : 1);
}

function auditLayout(layout: BloomProxy[]): CompositionAudit {
  const result = { closePairs: 0, closeSameForm: 0, projectedOverlaps: 0, projectedMainOverlaps: 0 };
  for (let i = 0; i < layout.length; i++) {
    for (let j = 0; j < i; j++) measure(layout[i], layout[j], result);
  }
  return result;
}

const adjustment: Record<FlowerPlanRole, number> = {
  main: 0.16, secondary: 0.23, filler: 0.29, cluster: 0.14, fruit: 0, line: 0
};

export function composeBouquet(slots: CompositionSlot[], seed: string) {
  const views = cameras(seed);
  const layout = slots.map(slot => project({
    slot, position: slot.group.position.clone(), screens: new Float64Array(views.length * 3)
  }, views));
  const before = auditLayout(layout);
  const moved: CompositionSlot[] = [];
  // Refine the small neighbours first. The main flowers only move if
  // the other changes have not opened a gap. Fruit and spikes are fixed.
  const order = [...layout].sort((a, b) => adjustment[b.slot.role] - adjustment[a.slot.role]);
  for (const entry of order) {
    const { slot } = entry;
    const limit = adjustment[slot.role];
    if (!limit) continue;
    function cost(candidate: BloomProxy) {
      let value = 0;
      for (const other of layout) if (other !== entry) value += measure(candidate, other);
      return value;
    }
    let best = cost(entry);
    if (best < 0.55) continue;
    const start = slot.group.position;
    const maxRadius = Math.max(1.76, Math.hypot(start.x, start.z));
    const rng = createRng(`${seed}:space:${slot.index}`);
    const candidate = { ...entry, position: new THREE.Vector3(), screens: new Float64Array(entry.screens.length) };
    for (let i = 0; i < 12; i++) {
      const step = rng.range(0.3, 1);
      const p = candidate.position.set(rng.range(-1, 1), rng.range(-0.72, 0.72), rng.range(-1, 1))
        .setLength(step * limit).add(start);
      if (Math.hypot(p.x, p.z) > maxRadius || p.y < lowestBloom(p, slot.role) || p.y > Math.max(2.08, start.y)) continue;
      const score = cost(project(candidate, views)) + step * (slot.role === 'main' ? 1.65 : 0.86);
      if (score < best) {
        best = score;
        entry.position.copy(p);
        entry.screens.set(candidate.screens);
      }
    }
  }
  const trial = auditLayout(layout);
  // Keep the original if a global gain came at the cost of the focal flowers.
  if (trial.projectedMainOverlaps > before.projectedMainOverlaps ||
      trial.projectedOverlaps > before.projectedOverlaps || trial.closePairs > before.closePairs ||
      trial.closeSameForm > before.closeSameForm) {
    return { moved, before, after: before };
  }
  for (const { position, slot } of layout) {
    const { group } = slot;
    if (group.position.equals(position)) continue;
    const sight = (v: THREE.Vector3) => v.clone().setY(v.y * 0.55 + 0.48).normalize();
    group.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(sight(group.position), sight(position)));
    group.position.copy(position);
    group.updateMatrix();
    moved.push(slot);
  }
  return { moved, before, after: trial };
}
