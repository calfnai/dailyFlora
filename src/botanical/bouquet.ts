import * as THREE from 'three';
import { createRng } from '../random';
import { buildConfirmedFoliage } from '../realisticLeafForms';
import type { FlowerAuditRecord, LeafInstanceRecord } from '../plantOwnership';
import type { DailyBouquetSpec, QualityProfile } from '../types';
import { flowerLabels, habitFor, planBranches, type Branch } from './architecture';
import { Surfaces, frame } from './surfaces';
import { drawBloom } from './bloom';

export function endFrame(stem: Branch) {
  const points = stem.curvePoints;
  const tip = points[points.length - 1];
  const tangent = tip.clone().sub(points[points.length - 2]);
  return frame(tip, tangent, stem.bloom?.roll);
}

function addFoliage(batch: Surfaces, stem: Branch, spec: DailyBouquetSpec, records: LeafInstanceRecord[], heads: Branch[]) {
  const rng = createRng(spec.seed + ':leaves:' + stem.stemId);
  const path = stem.curvePoints;
  const radial = path[path.length - 1].clone().setY(0).normalize();
  const axis = new THREE.Vector3(0, 1, 0);
  const phase = rng.range(-0.65, 0.65);
  const width = rng.range(0.043, 0.088);
  for (let k = 0; k < 9; k++) {
    const nodeIndex = 11 + k;
    const origin = path[nodeIndex];
    const t = k / 8;
    const tangent = origin.clone().sub(path[nodeIndex - 1]).normalize();
    const outward = radial.clone().applyAxisAngle(axis, phase + (k % 2 ? 1 : -1) * rng.range(0.89, 1.58));
    tangent.multiplyScalar(0.46 + t * 0.45);
    const dir = new THREE.Vector3();
    const roll = rng.range(-0.64, 0.64);
    const length = rng.range(0.26, 0.45) * (1 - 0.52 * t);
    const blade = width * (1 - 0.58 * t);
    const bend = rng.range(-0.32, 0.12);
    const twist = rng.range(-0.9, 0.9);
    const hue = new THREE.Color(rng.pick(spec.theme.leafPalette)).lerp(new THREE.Color('#69974a'), 0.50);
    // Prefer a free sector around the node. Skip a crowded node instead of
    // pushing an unattached blade out into empty space.
    let clear = false;
    for (const angle of [0, 0.65, -0.65, 1.18, -1.18]) {
      dir.copy(tangent).addScaledVector(outward.clone().applyAxisAngle(axis, angle), 0.84 - t * 0.56).normalize();
      const end = origin.clone().addScaledVector(dir, length);
      const segment = new THREE.Line3(origin, end);
      const q = new THREE.Vector3();
      clear = heads.every(head => {
        const center = head.curvePoints[head.curvePoints.length - 1];
        return segment.closestPointToPoint(center, true, q).distanceTo(center) > head.bloom!.radius * 1.09 + blade;
      });
      if (clear) break;
    }
    if (!clear) continue;
    const matrix = frame(origin, dir, roll);
    batch.grid(11, 6, matrix, (v, u, point, color) => {
      const profile = Math.pow(Math.sin(v * Math.PI), 0.80) * (1.16 - v * 0.44);
      const side = u * 2 - 1;
      const x = (blade * profile + 0.001) * side;
      const y = Math.abs(x) * 0.35 + Math.abs(x) * Math.sin(v * 24) * 0.04;
      const a = v * twist;
      point.set(x * Math.cos(a) - y * Math.sin(a), length * bend * v * v + x * Math.sin(a) + y * Math.cos(a), length * v);
      color.copy(hue).multiplyScalar(0.59 + v * 0.49 + (side === 0 ? 0.27 : 0) + 0.10 * Math.abs(side));
    });
    records.push({
      leafId: stem.stemId + ':leaf-' + k, stemId: stem.stemId, foliageProfile: stem.foliageProfile,
      leafArrangement: stem.leafArrangement, nodeIndex, nodePosition: origin.toArray(),
      growthStage: 1 - 0.48 * t, matrix: matrix.toArray(), color: '#' + hue.getHexString()
    });
  }
}

export function buildBotanicalBouquet(spec: DailyBouquetSpec, quality: QualityProfile, habit = habitFor(spec)) {
  const stems = planBranches(spec, quality.densityName, habit);
  const heads = stems.filter(stem => stem.primary);
  const flowerRecords: FlowerAuditRecord[] = [];
  const leaves: LeafInstanceRecord[] = [];
  const wood = new Surfaces();
  const foliage = new Surfaces();
  const petals = new Surfaces();
  const flowers = new THREE.Group();
  flowers.name = 'flowers';
  const high = quality.renderName === 'high';
  const green = new THREE.Color('#78984e');
  const dark = new THREE.Color('#416b35');
  const stemRng = createRng(spec.seed + ':vascular');
  for (const stem of stems) {
    const tint = green.clone().lerp(dark, stemRng.value()).lerp(new THREE.Color('#bfac60'), stemRng.range(0, 0.22));
    wood.stem(stem.curvePoints, stem.thickness, tint, stem.parent ? 4 : high ? 8 : 5);
    if (stem.source === 'temporary-legacy') addFoliage(foliage, stem, spec, leaves, heads);
    if (!stem.bloom) continue;
    const bloom = stem.bloom;
    const pose = endFrame(stem).scale(new THREE.Vector3().setScalar(bloom.radius));
    drawBloom(petals, flowers, bloom, pose, spec.seed + ':' + stem.stemId, high);
    flowerRecords.push({
      flowerId: stem.stemId + ':' + bloom.form,
      placementOrder: flowerRecords.length,
      matrix: pose.toArray(), colors: [bloom.color]
    });
  }
  const basal = buildConfirmedFoliage({
    stems, seed: spec.seed, palette: spec.theme.leafPalette, density: spec.leafDensity, context: 'bouquet'
  });
  leaves.push(...basal.leaves);
  const greens = new THREE.Group();
  greens.name = 'leaves';
  greens.add(foliage.mesh('foliage-branches'), basal.object);
  flowers.add(petals.mesh('petal-surfaces'));
  const object = new THREE.Group();
  object.name = 'botanical';
  object.add(wood.mesh('stems'), greens, flowers);
  // Keep one real specimen per form for the detail view, including small
  // flowers that may occur only on a lateral spray in this seed.
  const specimens = new Map<string, Branch>();
  for (const stem of stems) {
    if (stem.bloom && flowerLabels[stem.bloom.form] && !specimens.has(stem.bloom.form)) {
      specimens.set(stem.bloom.form, stem);
    }
  }
  object.userData.specimens = specimens;
  return { object, stems, leaves, flowerRecords };
}
