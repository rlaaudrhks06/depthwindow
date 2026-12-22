// 장면: 화면 테두리 격자 터널, 뒷벽까지 이어진 과녁, 뒤로 물린 가짜 창틀, 화면면(z = 0) 막대,
// 창틀을 지나 화면 앞까지 오가는 돌출 물체. 고정 광원 그림자와 안개를 쓴다. 단위 mm, 화면은 z = 0.
import * as THREE from 'three';
import { offAxis, fitFront } from './view.js';

export const ROOM_DEPTH = 400; // 터널 깊이(화면 뒤), mm

// 과녁: (x, y, z) 중심, r 반지름. 막대가 과녁에서 뒷벽까지 이어진다. 마지막 하나는 화면 앞으로 나온다.
export const TARGETS = [
  { x: 0, y: 0, z: -120, r: 24 },
  { x: -85, y: 45, z: -230, r: 16 },
  { x: 90, y: -35, z: -60, r: 18 },
  { x: -65, y: -50, z: -310, r: 14 },
  { x: 75, y: 55, z: -170, r: 13 },
  { x: 15, y: -15, z: 40, r: 9 },
];
// 기록용: 과녁 막대를 (x, y)에서 z0(뒷벽)부터 z1(과녁)까지로 나타낸다.
export const RODS = TARGETS.map(({ x, y, z }) => ({ x, y, z0: -ROOM_DEPTH, z1: z }));
// 가짜 창틀: 화면 뒤 depth mm, 그리기 영역 높이의 inset 비율만큼 테두리 안쪽, 띠 폭 bar mm
export const FRAME = { depth: 60, inset: 0.12, bar: 9 };
// z = 0 막대: 그리기 영역 가로의 ±at 비율 위치, 폭 mm. 돌출 물체가 지나가며 가리도록 가운데 가까이 둔다.
export const BARS = { at: 0.05, width: 3 };
// 돌출 물체: (x, y) 고정, z가 zMin~zMax를 period초 주기로 오간다(앞쪽은 짧게 머문다). r은 테두리 잘림 계산용 반지름.
export const POPOUT = { x: 0, y: -15, r: 16, zMin: -80, zMax: 60, period: 8 };

function bullseye(r) {
  const g = new THREE.Group();
  [[1, 0xd23c3c], [0.75, 0xf2f2f2], [0.5, 0xd23c3c], [0.25, 0xf2f2f2]].forEach(([k, color], i) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r * k, 48), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide }));
    m.position.z = i * 0.2; // 겹침 깜빡임 방지
    m.castShadow = true;
    g.add(m);
  });
  return g;
}

function tunnel(area) {
  const g = new THREE.Group();
  const { left: l, right: r, bottom: b, top: t } = area;
  const d = -ROOM_DEPTH;
  const pts = [];
  const seg = (x1, y1, z1, x2, y2, z2) => pts.push(x1, y1, z1, x2, y2, z2);
  for (let i = 0; i <= 8; i++) { // 깊이 방향 사각 고리
    const z = (d * i) / 8;
    seg(l, b, z, r, b, z); seg(r, b, z, r, t, z); seg(r, t, z, l, t, z); seg(l, t, z, l, b, z);
  }
  for (let i = 0; i <= 10; i++) { // 벽을 따라 뒤로 뻗는 선과 뒷벽 격자
    const x = l + ((r - l) * i) / 10, y = b + ((t - b) * i) / 10;
    seg(x, b, 0, x, b, d); seg(x, t, 0, x, t, d); seg(l, y, 0, l, y, d); seg(r, y, 0, r, y, d);
    seg(x, b, d, x, t, d); seg(l, y, d, r, y, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x4f7aa0 })));
  return g;
}

function shadowPlanes(area) {
  const { left: l, right: r, bottom: b, top: t } = area;
  const mat = new THREE.ShadowMaterial({ opacity: 0.45 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(r - l, t - b), mat);
  back.position.set((l + r) / 2, (b + t) / 2, -ROOM_DEPTH + 0.5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(r - l, ROOM_DEPTH), mat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((l + r) / 2, b + 0.5, -ROOM_DEPTH / 2);
  back.receiveShadow = floor.receiveShadow = true;
  return new THREE.Group().add(back, floor);
}

function frame(area, depth) {
  const { left: l, right: r, bottom: b, top: t } = area;
  const i = (t - b) * FRAME.inset, w = FRAME.bar;
  const L = l + i, R = r - i, B = b + i, T = t - i;
  const mat = new THREE.MeshStandardMaterial({ color: 0xc8ccd2 });
  const g = new THREE.Group();
  const box = (cx, cy, sx, sy) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, w), mat);
    m.position.set(cx, cy, -depth);
    m.castShadow = true;
    g.add(m);
  };
  box((L + R) / 2, T - w / 2, R - L, w);
  box((L + R) / 2, B + w / 2, R - L, w);
  box(L + w / 2, (B + T) / 2, w, T - B - 2 * w);
  box(R - w / 2, (B + T) / 2, w, T - B - 2 * w);
  return g;
}

function bars(area) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xf2f2f2, fog: false });
  const w = area.right - area.left, h = area.top - area.bottom;
  for (const k of [-BARS.at, BARS.at]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(BARS.width, h), mat);
    m.position.set((area.left + area.right) / 2 + k * w, (area.bottom + area.top) / 2, 0);
    g.add(m);
  }
  return g;
}

export function createCheckScene(canvas) {
  // 픽셀 비율 1, 가벼운 그림자: 레티나 해상도(×2)와 부드러운 그림자는 얼굴 추적과 GPU를 다퉈 추적이 15 fps로 떨어졌다
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0f12);
  scene.fog = new THREE.Fog(0x0d0f12, 520, 1300); // 먼 곳일수록 어둡게(대기 원근)
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  const a = (26 * Math.PI) / 180; // 수직에서 왼쪽으로 26° 기운 위쪽, 약간 앞쪽. 장면에 고정한다.
  sun.position.set(-Math.sin(a) * 600, Math.cos(a) * 600, 250);
  sun.target.position.set(0, 0, -ROOM_DEPTH / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 100, far: 1600 });
  scene.add(sun, sun.target);

  const targets = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xffb347 });
  for (const t of TARGETS) {
    const b = bullseye(t.r);
    b.position.set(t.x, t.y, t.z);
    const len = t.z + ROOM_DEPTH;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, len, 16), stemMat);
    stem.rotation.x = Math.PI / 2;
    stem.position.set(t.x, t.y, t.z - len / 2);
    stem.castShadow = true;
    targets.add(b, stem);
  }
  scene.add(targets);

  const pop = new THREE.Mesh(new THREE.TorusGeometry(11, 4, 24, 64), new THREE.MeshStandardMaterial({ color: 0x3fa7ff, flatShading: true }));
  pop.rotation.set(0.5, 0.4, 0); // 고정 자세: 움직임은 z축 하나만
  pop.castShadow = true;
  scene.add(pop);

  const opts = { tunnel: true, targets: true, frame: true, bars: true, shadows: true, popout: true, frameDepth: FRAME.depth };
  const areaGroups = { tunnel: null, shadow: null, frame: null, bars: null };
  let areaKey = '';
  const rebuild = (area) => {
    for (const g of Object.values(areaGroups)) if (g) scene.remove(g);
    areaGroups.tunnel = tunnel(area);
    areaGroups.shadow = shadowPlanes(area);
    areaGroups.frame = frame(area, opts.frameDepth);
    areaGroups.bars = bars(area);
    for (const g of Object.values(areaGroups)) scene.add(g);
  };
  const apply = () => {
    areaGroups.tunnel && (areaGroups.tunnel.visible = opts.tunnel);
    areaGroups.frame && (areaGroups.frame.visible = opts.frame);
    areaGroups.bars && (areaGroups.bars.visible = opts.bars);
    targets.visible = opts.targets;
    pop.visible = opts.popout;
    sun.castShadow = opts.shadows;
  };

  const camera = new THREE.PerspectiveCamera();
  return {
    set(next) {
      const depthChanged = next.frameDepth !== undefined && next.frameDepth !== opts.frameDepth;
      Object.assign(opts, next);
      if (depthChanged) areaKey = ''; // 다음 render에서 창틀을 새 깊이로 다시 만든다
      apply();
    },
    render(eye, area, tSec) {
      const key = JSON.stringify(area);
      if (key !== areaKey) { rebuild(area); apply(); areaKey = key; }
      const k = (1 - Math.cos((2 * Math.PI * tSec) / POPOUT.period)) / 2; // 0~1
      const popTarget = POPOUT.zMin + (POPOUT.zMax - POPOUT.zMin) * k * k; // 앞쪽은 짧게 머문다
      const popZ = fitFront(eye, area, { x: POPOUT.x, y: POPOUT.y, z: popTarget }, POPOUT.r);
      pop.position.set(POPOUT.x, POPOUT.y, popZ);
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
      const { rows } = offAxis(area, eye, 10, 5000);
      camera.position.set(eye.x, eye.y, eye.z);
      camera.rotation.set(0, 0, 0);
      camera.updateMatrixWorld();
      camera.projectionMatrix.set(...rows.flat());
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      renderer.render(scene, camera);
      return { popZ, popTarget };
    },
  };
}
