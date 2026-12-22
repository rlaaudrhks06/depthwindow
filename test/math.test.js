import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PANEL_MM_DEFAULT, jitterBudgetMm, drawArea, offAxis, depthLimits } from '../src/view.js';

const close = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const FULL = { left: -145.15, right: 145.15, bottom: -94.35, top: 94.35 };

test('jitterBudgetMm: 1 px = 0.1134 mm', () => {
  close(jitterBudgetMm(PANEL_MM_DEFAULT), 0.1134, 1e-4);
});

test('drawArea: 창이 화면 전체면 패널 전체', () => {
  const a = drawArea(PANEL_MM_DEFAULT, { w: 1470, h: 956 }, { w: 1470, h: 956 });
  close(a.left, FULL.left); close(a.right, FULL.right);
  close(a.bottom, FULL.bottom); close(a.top, FULL.top);
});

test('drawArea: 노치 띠만큼 위가 빈다', () => {
  const a = drawArea(PANEL_MM_DEFAULT, { w: 1470, h: 956 }, { w: 1470, h: 924 });
  close(a.top, 94.35 - 32 * (188.7 / 956));
  close(a.bottom, -94.35);
});

test('offAxis: 보고서 계산 예와 일치', () => {
  const p = offAxis(FULL, { x: 50, y: 30, z: 500 }, 10, 5000);
  close(p.l, -3.903); close(p.r, 1.903); close(p.b, -2.487); close(p.t, 1.287);
});

test('offAxis: 화면면(z=0) 점은 시점이 바뀌어도 같은 위치에 그려진다', () => {
  const ndc = (eye, pt) => {
    const { rows } = offAxis(FULL, eye, 10, 5000);
    const v = [pt.x - eye.x, pt.y - eye.y, pt.z - eye.z, 1];
    const c = rows.map((r) => r.reduce((s, m, i) => s + m * v[i], 0));
    return { x: c[0] / c[3], y: c[1] / c[3] };
  };
  const pt = { x: 80, y: -40, z: 0 };
  const a = ndc({ x: 0, y: 0, z: 500 }, pt);
  const b = ndc({ x: 120, y: 60, z: 420 }, pt);
  close(a.x, b.x, 1e-9); close(a.y, b.y, 1e-9);
  close(a.x, (80 - FULL.left) / 290.3 * 2 - 1, 1e-9);
});

test('depthLimits: σ = 0.5 mm, D = 500 mm', () => {
  const lim = depthLimits(500, 0.5, 0.1134);
  close(lim.behind, 146.66, 0.01);
  close(lim.front, 92.44, 0.01);
});

test('depthLimits: σ ≤ j면 화면 뒤 제한 없음', () => {
  assert.equal(depthLimits(500, 0.1, 0.1134).behind, Infinity);
});

import { OneEuro, Vec3Filter } from '../src/filter.js';

test('OneEuro: 상수 입력은 그대로', () => {
  const f = new OneEuro();
  for (let i = 0; i < 30; i++) close(f.filter(5, i / 30), 5, 1e-12);
});

test('OneEuro: 계단 입력 두 번째 출력 = alpha(1 Hz, 1/30 s)', () => {
  const f = new OneEuro({ minCutoff: 1, beta: 0 });
  f.filter(0, 0);
  const alpha = 1 / (1 + (1 / (2 * Math.PI)) / (1 / 30));
  close(f.filter(1, 1 / 30), alpha, 1e-9);
});

test('OneEuro: beta가 크면 경사 입력을 덜 늦게 따라간다', () => {
  const slow = new OneEuro({ beta: 0 });
  const fast = new OneEuro({ beta: 0.5 });
  let a, b;
  for (let i = 0; i <= 30; i++) { a = slow.filter(i * 10, i / 30); b = fast.filter(i * 10, i / 30); }
  assert.ok(300 - b < 300 - a);
});

test('Vec3Filter: 축별로 독립 필터링', () => {
  const f = new Vec3Filter();
  f.filter({ x: 0, y: 0, z: 500 }, 0);
  const p = f.filter({ x: 1, y: 0, z: 500 }, 1 / 30);
  assert.ok(p.x > 0 && p.x < 1);
  close(p.y, 0, 1e-12); close(p.z, 500, 1e-9);
});

import { eyeFromIris, calibrate, cameraOffset, yawFromMatrix } from '../src/track.js';

const CAL = { f: 1000, ipdMm: 63, deltaMm: 100, panelMm: { w: 290.3, h: 188.7 } };
const IMG = { w: 1280, h: 720 };

test('eyeFromIris: 영상 중앙 정면이면 (0, δ, Z)', () => {
  const e = eyeFromIris({ x: 577, y: 360 }, { x: 703, y: 360 }, IMG, CAL);
  close(e.z, 1000 * 63 / 126, 1e-9); // 500 mm
  close(e.x, 0, 1e-9); close(e.y, 100, 1e-9);
});

test('eyeFromIris: 관람자가 오른쪽으로 가면 영상에서는 왼쪽, 화면 좌표는 +x', () => {
  const e = eyeFromIris({ x: 477, y: 360 }, { x: 603, y: 360 }, IMG, CAL);
  close(e.x, 100 * 500 / 1000, 1e-9); // +50 mm
});

test('eyeFromIris: 영상에서 위로 가면 화면 좌표 +y', () => {
  const e = eyeFromIris({ x: 577, y: 260 }, { x: 703, y: 260 }, IMG, CAL);
  close(e.y, 100 + 50, 1e-9);
});

test('eyeFromIris: yaw로 줄어든 눈 간격을 보정한다', () => {
  const yaw = Math.PI / 6;
  const ipdPx = 126 * Math.cos(yaw);
  const e = eyeFromIris({ x: 640 - ipdPx / 2, y: 360 }, { x: 640 + ipdPx / 2, y: 360 }, IMG, CAL, yaw);
  close(e.z, 500, 1e-9);
});

test('calibrate: 카드 171.2 px, 500 mm → f = 1000, IPD = 63 mm', () => {
  const c = calibrate({ cardPx: 171.2, distanceMm: 500, ipdPx: 126 });
  close(c.f, 1000, 1e-9); close(c.ipdMm, 63, 1e-9);
});

test('cameraOffset: 렌즈가 윗변보다 3 mm 아래면 94.35 - 3', () => {
  close(cameraOffset({ w: 290.3, h: 188.7 }, -3), 91.35, 1e-9);
});

test('yawFromMatrix: y축 30° 회전 행렬(열 우선)', () => {
  const a = Math.PI / 6, c = Math.cos(a), s = Math.sin(a);
  const m = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  close(yawFromMatrix(m), a, 1e-12);
});

import { RollingStats, toCsv, CSV_FIELDS, loadCal, saveCal } from '../src/hud.js';

test('RollingStats: 창 밖 샘플은 버리고 표본 표준편차를 낸다', () => {
  const s = new RollingStats(1);
  s.push(0, 100);
  [1, 3].forEach((v, i) => s.push(1.5 + i * 0.1, v));
  close(s.std(), Math.SQRT2, 1e-12);
});

test('RollingStats: rate는 초당 샘플 수', () => {
  const s = new RollingStats(1);
  for (let i = 0; i <= 30; i++) s.push(i / 30, 0);
  close(s.rate(), 30, 1e-9);
});

test('toCsv: 헤더와 빈 칸 처리', () => {
  const csv = toCsv([{ t: 1, label: 'still', x: 2 }]);
  const [head, row] = csv.split('\n');
  assert.equal(head, CSV_FIELDS.join(','));
  assert.equal(row, '1,still,,,,2,,,,');
});

test('loadCal/saveCal: 저장값이 없으면 기본값, 있으면 복원', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const fallback = { f: 914 };
  assert.deepEqual(loadCal(storage, fallback), fallback);
  saveCal(storage, { f: 1000 });
  assert.deepEqual(loadCal(storage, fallback), { f: 1000 });
});

import { projectToScreen } from '../src/view.js';
import { poseFromMatrix } from '../src/track.js';

test('projectToScreen: 화면면(z=0) 점은 시점과 무관하게 제자리', () => {
  const p = { x: 80, y: -40, z: 0 };
  for (const eye of [{ x: 0, y: 0, z: 500 }, { x: 120, y: 60, z: 420 }]) {
    const s = projectToScreen(eye, p);
    close(s.x, 80, 1e-9); close(s.y, -40, 1e-9);
  }
});

test('projectToScreen: 화면 앞 점은 머리와 반대로, 화면 뒤 점은 같은 방향으로 움직인다', () => {
  const front = { x: 0, y: 0, z: 60 }, back = { x: 0, y: 0, z: -150 };
  const eye = { x: 100, y: 0, z: 500 };
  close(projectToScreen(eye, front).x, 100 * (1 - 500 / 440), 1e-9); // 음수
  close(projectToScreen(eye, back).x, 100 * (1 - 500 / 650), 1e-9);  // 양수
});

test('projectToScreen: offAxis NDC와 같은 위치', () => {
  const area = { left: -145.15, right: 145.15, bottom: -94.35, top: 94.35 };
  const eye = { x: 50, y: 30, z: 500 }, p = { x: 20, y: 10, z: -100 };
  const { rows } = offAxis(area, eye, 10, 5000);
  const v = [p.x - eye.x, p.y - eye.y, p.z - eye.z, 1];
  const c = rows.map((r) => r.reduce((s, m, i) => s + m * v[i], 0));
  const s = projectToScreen(eye, p);
  close((s.x - area.left) / 290.3 * 2 - 1, c[0] / c[3], 1e-9);
  close((s.y - area.bottom) / 188.7 * 2 - 1, c[1] / c[3], 1e-9);
});

test('poseFromMatrix: yaw 30°, pitch 10°, roll -5°와 이동량(열 우선)', () => {
  const r = (deg) => deg * Math.PI / 180;
  const [y, p, ro] = [r(30), r(10), r(-5)];
  // R = Ry(yaw) · Rx(pitch) · Rz(roll)
  const Ry = [[Math.cos(y), 0, Math.sin(y)], [0, 1, 0], [-Math.sin(y), 0, Math.cos(y)]];
  const Rx = [[1, 0, 0], [0, Math.cos(p), -Math.sin(p)], [0, Math.sin(p), Math.cos(p)]];
  const Rz = [[Math.cos(ro), -Math.sin(ro), 0], [Math.sin(ro), Math.cos(ro), 0], [0, 0, 1]];
  const mul = (A, B) => A.map((row) => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0)));
  const R = mul(mul(Ry, Rx), Rz);
  const data = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) data.push(i < 3 && j < 3 ? R[i][j] : i === 3 && j === 3 ? 1 : 0);
  data[12] = 1.5; data[13] = -2; data[14] = -45;
  const pose = poseFromMatrix(data);
  close(pose.yaw, y, 1e-9); close(pose.pitch, p, 1e-9); close(pose.roll, ro, 1e-9);
  close(pose.tx, 1.5, 1e-12); close(pose.ty, -2, 1e-12); close(pose.tz, -45, 1e-12);
});

import { PROTOCOL, protocolAt } from '../src/hud.js';

test('protocolAt: 단계 경계와 목표 위치', () => {
  assert.equal(protocolAt(0).step.label, 'ready');
  assert.equal(protocolAt(3).step.label, 'still');
  assert.equal(protocolAt(3).target, 0);
  const slow = PROTOCOL.find((s) => s.label === 'slow');
  const t0 = 3 + 10; // slow 시작
  close(protocolAt(t0 + 1 / (4 * slow.hz)).target, slow.amp, 1e-9); // 1/4 주기에서 최대
  close(protocolAt(t0 + 0.5).remain, slow.sec - 0.5, 1e-9);
  const total = PROTOCOL.reduce((s, p) => s + p.sec, 0);
  assert.equal(protocolAt(total), null);
});

import { OutlierGate } from '../src/filter.js';

test('OutlierGate: 안정된 값은 통과, 눈 간격 붕괴·순간 이동은 거름', () => {
  const g = new OutlierGate();
  const eye = (x) => ({ x, y: 50, z: 500 });
  for (let i = 0; i < 10; i++) assert.ok(g.accept(112, eye(i), i / 30));
  assert.equal(g.accept(13.7, eye(10), 10 / 30), false);          // 눈 간격 붕괴
  assert.equal(g.accept(112, eye(300), 11 / 30), false);          // 1/30초에 290 mm 이동
  assert.ok(g.accept(110, eye(11), 12 / 30));                     // 정상 복귀
});

test('OutlierGate: 연속으로 걸러지면 새 자세를 받아들인다', () => {
  const g = new OutlierGate();
  for (let i = 0; i < 10; i++) g.accept(112, { x: 0, y: 0, z: 500 }, i / 30);
  let t = 10 / 30, accepted = false;
  for (let i = 0; i < 7 && !accepted; i++, t += 1 / 30) accepted = g.accept(60, { x: 0, y: 0, z: 930 }, t);
  assert.ok(accepted);
});

import { irisDiameterPx, ipdFromIris, IRIS_MM } from '../src/track.js';

test('irisDiameterPx: 마주 보는 두 쌍 중 긴 쪽(눈꺼풀에 가린 세로는 짧다)', () => {
  const pts = [{ x: 10, y: 0 }, { x: 0, y: 8 }, { x: -10, y: 0 }, { x: 0, y: -8 }];
  close(irisDiameterPx(pts), 20, 1e-12);
});

test('ipdFromIris: 홍채 11.7 mm 기준 비율, 초점거리와 무관', () => {
  close(IRIS_MM, 11.7, 1e-12);
  close(ipdFromIris(126, 23.4), 63, 1e-9);
});

test('eyeFromIris: 한쪽 눈 기준(원본 영상에서 x가 작은 쪽이 관람자의 오른눈)', () => {
  const a = { x: 703, y: 360 }, b = { x: 577, y: 360 }; // a가 영상 오른쪽 = 관람자 왼눈
  const right = eyeFromIris(a, b, IMG, CAL, 0, 'right');
  const left = eyeFromIris(a, b, IMG, CAL, 0, 'left');
  close(right.z, 500, 1e-9); close(left.z, 500, 1e-9);
  close(right.x, 63 / 2, 1e-9);  // 오른눈은 화면 기준 +x
  close(left.x, -63 / 2, 1e-9);
  close(eyeFromIris(a, b, IMG, CAL, 0, 'mid').x, 0, 1e-9);
});

import { viewEye } from '../src/view.js';

test('viewEye: 기준점이 없으면 물리 시점 그대로', () => {
  const e = { x: 30, y: 90, z: 480 };
  assert.deepEqual(viewEye(e, null, { x: 2, y: 2, z: 1.5 }), e);
});

test('viewEye: 정중앙 맞추기 직후는 (0, 0, z0), 이동은 축별 배율만큼 커진다', () => {
  const origin = { x: 30, y: 90, z: 480 };
  const g = { x: 2, y: 3, z: 1.5 };
  const v0 = viewEye(origin, origin, g);
  close(v0.x, 0, 1e-12); close(v0.y, 0, 1e-12); close(v0.z, 480, 1e-12);
  const v = viewEye({ x: 40, y: 85, z: 500 }, origin, g);
  close(v.x, 20, 1e-12); close(v.y, -15, 1e-12); close(v.z, 510, 1e-12);
});

test('viewEye: 시점이 화면에 너무 가까워지지 않게 z 하한', () => {
  const v = viewEye({ x: 0, y: 0, z: 100 }, { x: 0, y: 0, z: 480 }, { x: 1, y: 1, z: 3 });
  close(v.z, 150, 1e-12);
});

import { fitFront } from '../src/view.js';

test('fitFront: 가운데 작은 물체와 화면 뒤 물체는 그대로', () => {
  const eye = { x: 0, y: 0, z: 500 };
  close(fitFront(eye, FULL, { x: 0, y: 0, z: 40 }, 12), 40, 1e-12);
  close(fitFront(eye, FULL, { x: 130, y: 0, z: -100 }, 12), -100, 1e-12);
});

test('fitFront: 테두리에 걸리면 들어가는 가장 큰 z로 민다', () => {
  const eye = { x: 0, y: 0, z: 500 };
  const z = fitFront(eye, FULL, { x: 130, y: 0, z: 60 }, 10);
  assert.ok(z < 60 && z > 0);
  const s = eye.z / (eye.z - z);
  close(130 * s + 10 * s, FULL.right - 2, 1e-6); // 오른쪽 끝이 여백 2 mm에 딱 닿는다
});

test('fitFront: 화면면에서도 안 들어가면 0', () => {
  close(fitFront({ x: 0, y: 0, z: 500 }, FULL, { x: 150, y: 0, z: 30 }, 10), 0, 1e-12);
});
