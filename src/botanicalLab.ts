import * as THREE from 'three';
import { BouquetScene } from './bouquetScene';
import { createDailySpec } from './spec';
import { resolveQuality } from './quality';
import { todayKey } from './random';
import { type Habit, type Branch, flowerLabels } from './botanical/architecture';
import { drawBloom } from './botanical/bloom';
import { Surfaces } from './botanical/surfaces';

const presets = {
  meadow: { theme: 'hillside-wild', title: '山岗小花' },
  spire: { theme: 'fairy-violet', title: '梦幻紫雾' },
  cascade: { theme: 'dewberry-morning', title: '晨露莓园' }
};
const labels: Record<string, string> = flowerLabels;
const canvas = document.querySelector('canvas')!;
const picker = document.querySelector('input')!;
const forms = document.querySelector<HTMLElement>('#forms')!;
const caption = document.querySelector('h1')!;
const summary = document.querySelector<HTMLElement>('#summary')!;
const orbit = document.querySelector<HTMLButtonElement>('#orbit')!;
const quality = resolveQuality('high', 'high');
const query = new URLSearchParams(location.search);
let habit: Habit = query.get('habit') === 'spire' ? 'spire' : query.get('habit') === 'cascade' ? 'cascade' : 'meadow';
let classic = false;
let layer = 'all';
let view: 'front' | 'side' | 'top' | 'back' = 'front';
let auto = false;
let selected = 'cosmos';
let sample = Number(query.get('sample'));
if (!Number.isSafeInteger(sample) || sample < 0) sample = 0;
picker.max = todayKey();
picker.value = query.get('date') || '2026-12-20';
if (!picker.value || picker.value > picker.max) picker.value = picker.max;
const specification = () => createDailySpec(picker.value, sample ? picker.value + ':study:' + sample : picker.value, presets[habit].theme);
let spec = specification();
const scene = new BouquetScene(canvas, spec, quality, habit);
const specimen = new THREE.Group();
scene.scene.add(specimen);
Object.assign(window, { __dailyFloraAudit: () => scene.getDebugStats() });

function mark(key: string, value: string) {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-' + key + ']')) {
    button.setAttribute('aria-pressed', String(button.dataset[key] === value));
  }
}

function camera() {
  scene.setStaticCameraView(view);
  scene.setAutomaticCameraEnabled(auto);
  if (auto) scene.setRotationSettings({ speed: 0.155, pitch: 0.24 });
  orbit.textContent = auto ? '暂停' : '旋转';
  mark('view', auto ? '' : view);
}

function showFlower() {
  specimen.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    for (const m of Array.isArray(child.material) ? child.material : [child.material]) m.dispose();
    if (child instanceof THREE.InstancedMesh) child.dispose();
  });
  specimen.clear();
  forms.replaceChildren();
  const specimens: Map<string, Branch> = scene.bouquet.getObjectByName('botanical')!.userData.specimens;
  const available = Object.keys(labels).filter(form => specimens.has(form));
  if (!available.includes(selected)) selected = available[0];
  for (const form of available) {
    const button = document.createElement('button');
    button.textContent = labels[form];
    button.dataset.form = form;
    button.onclick = () => { selected = form; display(); };
    forms.append(button);
  }
  mark('form', selected);
  forms.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const head = specimens.get(selected)!;
  const batch = new Surfaces();
  const pose = new THREE.Matrix4().makeRotationX(-0.29).multiply(new THREE.Matrix4().makeRotationZ(head.bloom!.roll));
  pose.scale(new THREE.Vector3().setScalar(selected === 'tulip' ? 0.96 : 1.18));
  drawBloom(batch, specimen, head.bloom!, pose, spec.seed + ':' + head.stemId, true);
  specimen.position.set(0, 0.66, 0);
  if (selected !== 'narcissus') specimen.add(batch.mesh('specimen'));
}

function display() {
  const single = layer === 'flower';
  const structure = scene.bouquet.getObjectByName('botanical');
  scene.bouquet.rotation.y = 0;
  scene.bouquet.visible = !single;
  specimen.visible = single;
  forms.hidden = !single;
  if (single) showFlower();
  if (structure) {
    structure.getObjectByName('flowers')!.visible = layer === 'all';
    structure.getObjectByName('leaves')!.visible = layer !== 'stems';
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-layer]')) b.disabled = classic && b.dataset.layer !== 'all';
  mark('habit', habit);
  mark('version', classic ? 'classic' : 'botanical');
  mark('layer', layer);
  caption.textContent = single ? labels[selected] : presets[habit].title;
  summary.textContent = picker.value + (sample ? '　/　' + String(sample).padStart(2, '0') : '');
  const audit = scene.getDebugStats();
  canvas.dataset.heads = String(audit.flowerAudit.flowerCount);
  camera();
}

function rebuild() {
  spec = specification();
  scene.rebuild(spec, quality, classic ? 'classic' : habit);
  scene.scene.fog = new THREE.Fog(spec.theme.background, 6.25, 13.2);
  const url = new URL(location.href);
  url.searchParams.set('habit', habit);
  url.searchParams.set('date', picker.value);
  if (sample) url.searchParams.set('sample', String(sample));
  else url.searchParams.delete('sample');
  if (location.protocol !== 'file:') history.replaceState({}, '', url);
  display();
}

document.querySelectorAll<HTMLButtonElement>('[data-habit]').forEach(button => {
  button.onclick = () => { habit = button.dataset.habit as Habit; rebuild(); };
});
document.querySelectorAll<HTMLButtonElement>('[data-version]').forEach(button => {
  button.onclick = () => { classic = button.dataset.version === 'classic'; layer = 'all'; rebuild(); };
});
document.querySelectorAll<HTMLButtonElement>('[data-layer]').forEach(button => {
  button.onclick = () => { layer = button.dataset.layer!; display(); };
});
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(button => {
  button.onclick = () => { view = button.dataset.view as typeof view; auto = false; camera(); };
});
orbit.onclick = () => {
  auto = !auto;
  scene.setAutomaticCameraEnabled(auto);
  if (auto) scene.setRotationSettings({ speed: 0.155, pitch: 0.24 });
  orbit.textContent = auto ? '暂停' : '旋转';
  mark('view', '');
};
picker.onchange = () => {
  if (!picker.value || picker.value > todayKey()) picker.value = todayKey();
  sample = 0;
  rebuild();
};
document.querySelector<HTMLButtonElement>('#shuffle')!.onclick = () => { sample++; rebuild(); };
function resize() {
  scene.setZoomOffset(0.12);
  scene.resize();
  const verticalSpan = Math.max(4.12, 3.83 / scene.camera.aspect);
  const distance = scene.cameraDistanceForViewport();
  scene.camera.zoom = 2 * distance * Math.tan(THREE.MathUtils.degToRad(scene.camera.fov / 2)) / verticalSpan;
  scene.camera.updateProjectionMatrix();
}
document.querySelector<HTMLButtonElement>('#reset')!.onclick = () => { auto = false; view = 'front'; resize(); camera(); };
document.querySelector<HTMLButtonElement>('#in')!.onclick = () => scene.zoomBy(-0.45);
document.querySelector<HTMLButtonElement>('#out')!.onclick = () => scene.zoomBy(0.45);
canvas.addEventListener('wheel', event => { event.preventDefault(); scene.zoomBy(event.deltaY * 0.003); }, { passive: false });
canvas.addEventListener('pointerdown', () => { auto = false; scene.setAutomaticCameraEnabled(false); orbit.textContent = '旋转'; mark('view', ''); });
window.addEventListener('resize', resize);
resize();
display();
scene.start();
