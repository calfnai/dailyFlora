import { BouquetScene } from './bouquetScene';
import { createDailySpec } from './spec';
import { resolveQuality } from './quality';
import { combinations, varyComposition } from './compositionChoices';

const date = '2026-12-20';
const daily = document.body.hasAttribute('data-daily') || new URLSearchParams(location.search).has('daily');
const replay = daily || document.body.hasAttribute('data-replay') || new URLSearchParams(location.search).has('replay');
const cameras = ['front', 'side', 'back', 'top'] as const;
let cameraIndex = 0;
let magnified = false;
const quality = resolveQuality('high', 'high');
const theme = document.querySelector('select')!;
const grid = document.querySelector<HTMLElement>('#grid')!;
const tabs = [...document.querySelectorAll<HTMLButtonElement>('nav button')];
const note = document.querySelector<HTMLElement>('#note')!;
const copy = document.querySelector<HTMLButtonElement>('#copy')!;
const labels = [['原样', '收近', '拉开'], ['原样', '小一点', '大一点'], ['原样', '更疏', '更密'], ['原样', '我的组合']];
const help = document.querySelector('#help')!;
const initialHelp = help.textContent;
const votes = new Map<string, string>();
const choices = () => votes.get(theme.value) ?? '---';
let axis = replay ? 3 : 0;
let angle = 0;
let pending = 0;

function select(letter: string) {
  if (axis === 3) return;
  const code = [...choices()];
  code[axis] = code[axis] === letter ? '-' : letter;
  votes.set(theme.value, code.join(''));
  try { localStorage.setItem('dailyflora:study:01:' + theme.value, choices()); } catch { /* file storage is optional */ }
  mark();
}

const panels = [...'ABC'].map((letter, index) => {
  const fragment = document.querySelector('template')!.content.cloneNode(true) as DocumentFragment;
  const card = fragment.querySelector('article')!;
  const image = fragment.querySelector<HTMLElement>('.image')!;
  const label = fragment.querySelector('button')!;
  label.onclick = () => select(letter);
  let startX = 0;
  let startY = 0;
  let startAngle = 0;
  let moved = false;
  image.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    image.setPointerCapture(event.pointerId);
    startX = event.clientX;
    startY = event.clientY;
    startAngle = angle;
    moved = false;
  };
  image.onpointermove = event => {
    if (!image.hasPointerCapture(event.pointerId)) return;
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 5) moved = true;
    if (!moved) return;
    angle = startAngle + (event.clientX - startX) * Math.PI / image.clientWidth;
    if (!pending) pending = requestAnimationFrame(() => { pending = 0; draw(); });
  };
  image.onpointerup = event => {
    if (!image.hasPointerCapture(event.pointerId)) return;
    image.releasePointerCapture(event.pointerId);
    if (!moved) select(letter);
  };
  grid.append(fragment);
  return { index, letter, card, label, canvas: card.querySelector('canvas')!, scene: null as BouquetScene | null, key: '' };
});

function mark() {
  if (replay) {
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === cameraIndex)));
    const spec = createDailySpec(theme.value, theme.value);
    document.querySelector('h2')!.textContent = spec.flowerPlan.cnName;
    note.textContent = theme.value + (daily && theme.value < date ? '　/　历史日期试排' : theme.value.startsWith('2026-07') ? '　/　已验收日期回看' : '');
    document.querySelector<HTMLButtonElement>('#reset')!.textContent = magnified ? '看整束' : '看细节';
    for (const { index, label, card } of panels) {
      card.hidden = index === 2;
      label.disabled = true;
      label.querySelector('span')!.textContent = index === 0 ? '原样' : daily ? '重构稿' : '结构调整';
    }
    return;
  }
  const code = choices();
  tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === axis)));
  document.querySelector('h2')!.textContent = tabs[axis].textContent;
  document.querySelector('output')!.textContent = code;
  copy.disabled = code === '---';
  copy.textContent = '复制选择';
  note.textContent = axis === 3 ? '未选项保持原样' : '花型、花色和数量相同';
  help.textContent = axis === 3 ? '左右拖动同步旋转，点上方任一项可以改选。' : initialHelp;
  for (const { card, label, index, letter } of panels) {
    card.hidden = index === 2 && axis === 3;
    label.disabled = axis === 3;
    label.setAttribute('aria-pressed', String(axis !== 3 && code[axis] === letter));
    label.querySelector('b')!.textContent = axis === 3 ? '' : letter;
    label.querySelector('span')!.textContent = labels[axis][index] ?? '';
  }
}

function draw(resize = false) {
  for (const { card, scene } of panels) {
    if (card.hidden || !scene) continue;
    if (resize) {
      // Keep lighting and perspective stable when changing from three panes to two.
      scene.resize();
      const distance = scene.cameraDistanceForViewport() - scene.getZoomOffset();
      scene.setZoomOffset(6.1 - distance);
      scene.renderer.setPixelRatio(1.75);
      scene.resize();
      const { camera } = scene;
      const height = Math.max(4.08, 4.90 / camera.aspect);
      camera.zoom = (magnified ? 3.9 : 2) * scene.cameraDistanceForViewport() * Math.tan(camera.fov * Math.PI / 360) / height;
      camera.updateProjectionMatrix();
    }
    scene.bouquet.rotation.y = angle;
    scene.setStaticCameraView(cameras[cameraIndex]);
  }
}

function display() {
  grid.classList.toggle('pair', axis === 3);
  mark();
  const base = replay ? createDailySpec(theme.value, theme.value) : createDailySpec(date, date, theme.value);
  for (const panel of panels) {
    if (panel.card.hidden) continue;
    const code = axis === 3 ? choices() : '-'.repeat(axis) + panel.letter + '-'.repeat(2 - axis);
    const params = panel.index === 0 ? '---' : code;
    const key = theme.value + params;
    if (key === panel.key) continue;
    const spec = varyComposition(base, params);
    const mode = replay && panel.index === 1 ? (daily ? 'daily' : 'relations') : 'classic';
    if (panel.scene) panel.scene.rebuild(spec, quality, mode);
    else panel.scene = new BouquetScene(panel.canvas, spec, quality, mode);
    panel.key = key;
    panel.card.style.backgroundColor = base.theme.background;
  }
  draw(true);
}

// The review page exposes only generated flower records, never saved preferences.
Object.assign(window, { __dailyFloraStudyAudit: () => panels.filter(panel => !panel.card.hidden)
  .map(panel => panel.scene!.getDebugStats().flowerAudit.records) });

if (replay) {
  const title = daily ? '花束重构' : '花束回看';
  document.title = 'DailyFlora · ' + title;
  document.querySelector('header small')!.textContent = title;
  document.querySelector('nav')!.setAttribute('aria-label', '视角');
  document.querySelector<HTMLElement>('footer .row')!.style.display = 'none';
  help.textContent = '左右拖动同步旋转　·　选择日期回看同一天的两束花';
  theme.setAttribute('aria-label', '样本日期');
  const dates = daily
    ? ['12-20', '12-19', '12-17', '12-13', '12-09', '12-04', '12-03', '12-02', '07-07', '07-11', '07-13', '07-16']
    : ['12-03', '12-17', '12-20', '12-09', '07-07', '07-11', '07-13', '07-16'];
  theme.replaceChildren(...dates.map(d => new Option(d.replace('-', ' 月 ') + ' 日', '2026-' + d)));
  tabs.forEach((tab, i) => {
    tab.textContent = ['正面', '侧面', '背面', '俯视'][i];
    tab.onclick = () => { cameraIndex = i; angle = 0; mark(); draw(); };
  });
  document.querySelector<HTMLButtonElement>('#reset')!.onclick = () => {
    magnified = !magnified;
    mark();
    draw(true);
  };
} else {
  for (const { value } of theme.options) {
    try {
      const saved = localStorage.getItem('dailyflora:study:01:' + value);
      if (saved && combinations.test(saved)) votes.set(value, saved);
    } catch { /* private browsing can disable storage */ }
  }
  tabs.forEach((tab, i) => { tab.onclick = () => { axis = i; display(); }; });
  document.querySelector<HTMLButtonElement>('#reset')!.onclick = () => { angle = 0; draw(); };
  copy.onclick = async () => {
    const text = theme.selectedOptions[0].text + ' ' + choices();
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = '已复制';
    } catch {
      note.textContent = '可直接复制　' + text;
    }
  };
}
theme.onchange = () => { angle = 0; display(); };
window.addEventListener('resize', () => draw(true));
display();
