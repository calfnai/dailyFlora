import * as THREE from 'three';
import { createRng } from '../random';
import { createFrilledNarcissusFlower } from '../floraPrimitives';
import type { Bloom } from './architecture';
import { Surfaces } from './surfaces';

const tau = 2 * Math.PI;
const green = new THREE.Color('#63913e');
const pollen = new THREE.Color('#ffd548');
const honey = new THREE.Color('#d38123');
const wine = new THREE.Color('#3b243a');
const light = new THREE.Color('#fff5de');

// Unit radius, flower face along local +Z, receptacle at the origin.
// Each whorl has its own inclination, overlap and edge shape.
export function drawBloom(batch: Surfaces, extras: THREE.Group, bloom: Bloom, pose: THREE.Matrix4, seed: string, high: boolean) {
  const { form, openness } = bloom;
  const rng = createRng(seed);
  const base = new THREE.Color(bloom.color);
  const small = form === 'umbel' || form === 'bell';
  const layered = form === 'ranunculus' || form === 'dahlia';
  if (form === 'narcissus') {
    const corona = createFrilledNarcissusFlower({
      seed, position: new THREE.Vector3(), scale: 1, colorPalette: [bloom.color, '#fff5dd', '#ffb52e', '#ffdd5c', '#63804a'],
      openness, density: 1, curvature: 0.55, role: 'hero'
    });
    corona.scale.setScalar(0.72);
    corona.applyMatrix4(pose);
    extras.add(corona);
    return;
  }
  if (form === 'berry' || form === 'bud') {
    const bud = form === 'bud';
    batch.oval(pose, 0, 0, 0.56, bud ? 0.64 : 0.94, bud ? 0.64 : 0.94, bud ? 1.11 : 0.95, base, 10);
    batch.oval(pose, 0, 0, -0.06, 0.51, 0.51, 0.33, green);
    if (!bud) batch.oval(pose, 0, 0, 1.46, 0.21, 0.21, 0.08, wine, 6);
    return;
  }

  const tulip = form === 'tulip';
  const cup = form === 'ranunculus';
  const dark = form === 'anemone';
  const daisy = form === 'chamomile';
  const bell = form === 'bell';
  const detailed = high && !small && !daisy;
  batch.oval(pose, 0, 0, -0.024, 0.215, 0.215, 0.17, green, 10);

  function whorl(n: number, phase: number, reach: number, halfWidth: number, lift: number,
    fold: number, curl: number, rootHeight: number, tint: THREE.Color) {
    for (let i = 0; i < n; i++) {
      const a = phase + tau * (i + rng.range(-0.047, 0.047)) / n;
      const cos = Math.cos(a), sin = Math.sin(a);
      const width = halfWidth * rng.range(0.91, 1.08);
      const length = reach * rng.range(0.93, 1.05);
      const tip = lift + rng.range(-0.068, 0.068);
      const twist = rng.range(-0.15, 0.15);
      const hue = tint.clone().multiplyScalar(rng.range(0.85, 1.12));
      const root = hue.clone().lerp(dark ? wine : honey, dark ? 0.54 : 0.10).multiplyScalar(0.43);
      const edge = hue.clone().lerp(light, form === 'dahlia' ? 0.23 : 0.16);
      const crease = rng.range(0, tau);
      const pointed = form === 'dahlia';
      const columns = small ? 4 : detailed ? (pointed ? 8 : 18) : 6;
      batch.grid(small ? 4 : detailed ? 13 : 6, columns, pose, (t, u, p, color) => {
        const v = u * 2 - 1;
        const w = Math.sin(Math.PI * t);
        const ribs = Math.sin(v * 14 + crease + t * 2.4);
        const rounded = 1 - Math.sqrt(1 - v * v);
        if (cup || tulip) {
          // Wrap petals around a shared axis. Each successive layer tucks
          // behind the next at one edge and rolls over it at the other.
          const angle = a + (Math.PI / n) * v * (1.18 + 0.14 * w) + t * (cup ? 0.38 : 0.12);
          const rim = (tulip ? 0.22 : 0.09) * rounded;
          const r = 0.033 + length * (0.68 * Math.sin(t * 2.44) + (0.44 - curl) * t
            + v * 0.088 * t + ribs * 0.012 * t + 0.044 * v * v * w);
          const z = rootHeight * (0.42 + 0.58 * t) + tip * (t - rim * t * t - 0.086 * w)
            + twist * v * t * 0.21 + 0.009 * ribs * t;
          p.set(r * Math.cos(angle), r * Math.sin(angle), z);
        } else {
          const section = pointed ? 0.014 + w ** 0.78 :
            0.05 + 0.62 * Math.sin(t * 2.41) + 0.40 * t;
          const across = v * width * section;
          const scallop = form === 'cosmos' ? 0.026 * ribs : dark ? 0.011 * ribs : 0;
          const r = 0.043 + length * t - curl * t ** 3 +
            (pointed ? 0 : (scallop - (daisy ? 0.095 : 0.18) * rounded) * t ** 3);
          const z = rootHeight * (0.64 + 0.36 * t) + tip * t + fold * (0.5 * v * v * section - 0.53 * w)
            + twist * v * t * section + ribs * 0.009 * section + 0.018 * Math.cos(v * 6) * section;
          p.set(r * cos - across * sin, r * sin + across * cos, z);
        }
        color.copy(root).lerp(hue, Math.min(1, t * 1.55)).lerp(edge, t ** 2)
          .multiplyScalar(0.94 + 0.06 * ribs + 0.11 * v * v);
      });
    }
  }

  if (layered) {
    const layers = cup ? 8 : 6;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const color = base.clone().lerp(light, (1 - t) * 0.30).multiplyScalar(1 - t * 0.48);
      const spread = (1 - t * 0.84) * (0.78 + 0.22 * openness);
      whorl((cup ? 11 : 17) - i, i * 0.88, spread, (cup ? 0.38 : 0.18) * (1 - 0.55 * t),
        (cup ? 0.51 : 0.14) + (cup ? 0.24 : 0.47) * t + (1 - openness) * 0.52,
        cup ? 0.40 : 0.32, cup ? 0.074 : 0.028, t * 0.19, color);
    }
    batch.oval(pose, 0, 0, 0.38, 0.105, 0.105, 0.36, base.clone().multiplyScalar(0.48));
    for (let i = 0; i < 16; i++) {
      const r = Math.sqrt(i / 16) * 0.103;
      batch.oval(pose, Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r, 0.69, 0.025, 0.022, 0.080, honey, 5);
    }
    return;
  }
  if (tulip) {
    whorl(3, 0, 0.97, 0.69, 1.36, 0.42, 0.51 - openness * 0.24, 0, base);
    whorl(3, tau / 6, 0.78, 0.57, 1.43, 0.46, 0.56 - openness * 0.22, 0.05, base.clone().lerp(light, 0.15));
    batch.oval(pose, 0, 0, 0.42, 0.077, 0.077, 0.45, new THREE.Color('#b2c24d'));
    for (let i = 0; i < 6; i++) {
      const x = Math.cos(i * tau / 6) * 0.153, y = Math.sin(i * tau / 6) * 0.153;
      batch.oval(pose, x, y, 0.34, 0.02, 0.02, 0.37, pollen);
      batch.oval(pose, x, y, 0.75, 0.047, 0.05, 0.14, wine);
    }
    return;
  }
  if (small) whorl(bell ? 6 : 5, 0, 1.04, 0.45, bell ? 0.86 : 0.28, 0.36, 0.14, 0, base);
  else if (daisy) whorl(14, 0, 0.93, 0.134, -0.13, 0.08, 0, 0, base);
  else if (dark) {
    whorl(5, 0, 1, 0.46, 0.26, 0.24, 0.05, 0, base);
    whorl(4, 0.58, 0.91, 0.45, 0.43, 0.28, 0.05, 0.05, base);
  } else whorl(8, 0, 1, 0.34, 0.13 + (1 - openness) * 0.81, 0.21, 0.02, 0, base);

  const disk = dark ? 0.25 : daisy ? 0.32 : 0.208;
  const depth = daisy ? 0.24 : 0.15;
  batch.oval(pose, 0, 0, 0.077, disk, disk, depth, dark ? wine : honey, small ? 6 : 12);
  if (small) return;
  if (dark) {
    for (let i = 0; i < 62; i++) {
      const a = i * tau / 62;
      const r = rng.range(0.274, 0.34);
      const x = Math.cos(a), y = Math.sin(a);
      const h = rng.range(0.145, 0.25);
      batch.grid(2, 4, pose, (t, u, p, color) => {
        const d = 0.173 + t * (r - 0.173);
        p.set(x * d + 0.005 * Math.cos(u * tau), y * d + 0.005 * Math.sin(u * tau), 0.05 + h * t);
        color.copy(wine);
      });
      batch.oval(pose, x * r, y * r, h + 0.05, 0.014, 0.014, 0.023, wine, 5);
    }
  }
  const grains = detailed ? 125 : 18;
  for (let i = 0; i < grains; i++) {
    const t = (i + 0.5) / grains;
    const a = i * 2.39996323;
    const r = disk * Math.sqrt(t) * 0.98;
    const z = 0.073 + depth * Math.sqrt(1 - t);
    const size = (detailed ? 0.026 : 0.057) * rng.range(0.78, 1.12);
    const tint = dark ? (t > 0.73 ? new THREE.Color('#b595ad') : wine) : rng.pick([pollen, honey]);
    batch.oval(pose, Math.cos(a) * r, Math.sin(a) * r, z, size, size, size * 1.5, tint, detailed ? 7 : 5);
  }
}
