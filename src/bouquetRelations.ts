import * as THREE from 'three';
import { createRng, type Rng } from './random';
import type { RealisticFlowerDefinition } from './realisticFlowerForms';

const face = new THREE.Vector3(0, 0, 1);
const upright = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3(1, 0, 0);

export function faceAxis(definition: RealisticFlowerDefinition) {
  return definition.id === 'calla' || definition.id === 'tulip' ? upright : face;
}

export function orientSingleBloom(
  group: THREE.Group, definition: RealisticFlowerDefinition, point: THREE.Vector3,
  rng: Rng, id: string
) {
  // As in the August study, rotate the face normal, then roll around it.
  // The original two random draws stay in the placement stream. New variation
  // uses a separate stream so the next flower does not move.
  const pose = createRng(id + ':facing');
  const target = point.clone().setY(point.y * 0.55 + 0.48);
  if (target.lengthSq() < 1e-8) target.copy(upright);
  const axis = faceAxis(definition);
  target.normalize().applyAxisAngle(upright, pose.range(-0.72, 0.72))
    .applyAxisAngle(right, pose.range(-0.24, 0.24));
  group.quaternion.setFromUnitVectors(axis, target);
  const roll = rng.range(0, 2 * Math.PI);
  group.rotateOnAxis(axis, definition.id === 'phalaenopsis' ? Math.sin(roll) * 0.42 : roll);
  group.rotateX(rng.range(-0.28, 0.28));
}

// The leaf spray is built along local X, not Y. Direct its actual spine
// out of the binding point. Preserve the original tilt around that spine.
export function orientSpray(group: THREE.Group, tie: THREE.Vector3) {
  const nodes: number[][] = group.userData.localStemCurvePoints;
  const axis = new THREE.Vector3().fromArray(nodes[nodes.length - 1])
    .sub(new THREE.Vector3().fromArray(nodes[0])).normalize().applyQuaternion(group.quaternion);
  const target = group.position.clone().sub(tie);
  if (target.lengthSq() > 1e-8) {
    group.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(axis, target.normalize()));
  }
}

export interface BloomPlacement {
  group: THREE.Group;
  index: number;
  filler: boolean;
  radius: number;
}

const views = Array.from({ length: 8 }, (_, i) => {
  const yaw = i * Math.PI / 4;
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(0.34), Math.sin(0.34), Math.cos(yaw) * Math.cos(0.34));
});
views.push(upright);

// Compare the projected centres from around the vase. An overlap in one
// projection is natural. Close neighbours in 3D or across many views cost more.
function crowding(p: THREE.Vector3, radius: number, occupied: BloomPlacement[]) {
  let cost = 0;
  const delta = new THREE.Vector3();
  const centre = new THREE.Vector3(0, 0.68, 0);
  const adjusted = new THREE.Vector3();
  for (const other of occupied) {
    delta.subVectors(p, other.group.position);
    const d2 = delta.lengthSq();
    const gap = radius + other.radius;
    const min2 = gap * gap;
    cost += 4 * Math.max(0, 1 - d2 / min2);
    for (const view of views) {
      // Compare at the same perspective depth, including the enlargement
      // of a near flower as the camera passes it.
      const rel = adjusted.subVectors(other.group.position, centre);
      const depth = delta.dot(view);
      const scale = 1 - depth / (6.1 - rel.dot(view));
      adjusted.multiplyScalar(1 - scale).add(delta);
      const separation = adjusted.lengthSq() - adjusted.dot(view) ** 2;
      const projectedGap = radius + other.radius * scale;
      const overlap = Math.max(0, 1 - separation / (projectedGap ** 2 * 0.58));
      cost += overlap * overlap;
    }
  }
  return cost;
}

// Only move filler flowers. Larger forms establish the silhouette beforehand.
export function spaceFillers(placements: BloomPlacement[], seed: string) {
  const occupied = placements.filter(item => !item.filler);
  const moved: BloomPlacement[] = [];
  for (const item of placements) {
    if (!item.filler) continue;
    const start = item.group.position;
    let score = crowding(start, item.radius, occupied);
    if (score > 0.35) {
      const rng = createRng(seed + ':gaps:' + item.index);
      const limit = Math.min(0.32, item.radius * 2);
      const best = start.clone();
      for (let i = 0; i < 14; i++) {
        const step = rng.range(0.32, 1);
        const offset = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.7, 0.7), rng.range(-1, 1));
        const p = offset.setLength(step * limit).add(start);
        if (p.y < Math.min(0.02, start.y) || p.y > Math.max(2.08, start.y)) continue;
        if (Math.hypot(p.x, p.z) > Math.max(1.76, Math.hypot(start.x, start.z))) continue;
        const next = crowding(p, item.radius, occupied) + step * 0.48;
        if (next < score) { best.copy(p); score = next; }
      }
      if (!best.equals(start)) {
        start.copy(best);
        item.group.updateMatrix();
        moved.push(item);
      }
    }
    occupied.push(item);
  }
  return moved;
}
