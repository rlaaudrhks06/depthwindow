// 화면 기하: 그리기 영역, off-axis 투영, 깊이 한계식. 단위 mm, 원점 패널 중심, +z 관람자 쪽.

export const PANEL_PX = { w: 2560, h: 1664 };
export const PANEL_MM_DEFAULT = { w: 290.3, h: 188.7 };

export function jitterBudgetMm(panelMm) {
  return panelMm.w / PANEL_PX.w;
}

// ponytail: 전체 화면 창이 패널 아래쪽에 붙고 노치 띠만 위에 빈다고 가정한다.
// 검증 막대가 위아래로 어긋나면 window.screenY 기반 계산으로 바꾼다.
export function drawArea(panelMm, screenCss, innerCss) {
  const kx = panelMm.w / screenCss.w;
  const ky = panelMm.h / screenCss.h;
  const left = -panelMm.w / 2;
  const top = panelMm.h / 2 - (screenCss.h - innerCss.h) * ky;
  return { left, right: left + innerCss.w * kx, bottom: top - innerCss.h * ky, top };
}

// Kooima 일반화 투영의 축 정렬 화면 특수형. 화면은 z = 0, 눈은 z > 0.
export function offAxis(area, eye, near, far) {
  const k = near / eye.z;
  const l = (area.left - eye.x) * k;
  const r = (area.right - eye.x) * k;
  const b = (area.bottom - eye.y) * k;
  const t = (area.top - eye.y) * k;
  const rows = [
    [(2 * near) / (r - l), 0, (r + l) / (r - l), 0],
    [0, (2 * near) / (t - b), (t + b) / (t - b), 0],
    [0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near)],
    [0, 0, -1, 0],
  ];
  return { l, r, b, t, rows };
}

// 장면을 그릴 시점. origin(정중앙 맞추기 때의 눈 위치)이 있으면 그 자리를 화면 정면(0, 0, origin.z)으로 삼고,
// 거기서 움직인 양을 축별 배율 gain만큼 키운다. origin이 없으면 물리 시점 그대로다.
// ponytail: z 하한 150 mm는 고정값, 화면에 더 가까이 붙는 사용이 생기면 조절값으로 뺀다.
export function viewEye(eye, origin, gain) {
  if (!origin) return eye;
  return {
    x: gain.x * (eye.x - origin.x),
    y: gain.y * (eye.y - origin.y),
    z: Math.max(150, origin.z + gain.z * (eye.z - origin.z)),
  };
}

// 화면 앞(z > 0)의 반지름 r 구가 그리기 영역 안(여백 margin mm)에 투영되는 가장 큰 z(≤ p.z).
// 앞으로 나온 물체가 실제 화면 테두리에 잘리면 착시가 깨지므로, 걸리면 화면 쪽으로 민다.
export function fitFront(eye, area, p, r, margin = 2) {
  const fits = (z) => {
    const s = eye.z / (eye.z - z);
    const x = eye.x + s * (p.x - eye.x), y = eye.y + s * (p.y - eye.y), rr = r * s;
    return x - rr >= area.left + margin && x + rr <= area.right - margin
      && y - rr >= area.bottom + margin && y + rr <= area.top - margin;
  };
  if (p.z <= 0 || fits(p.z)) return p.z;
  let lo = 0, hi = p.z;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (fits(m)) lo = m; else hi = m;
  }
  return lo;
}

// 눈에서 점 p로 가는 시선이 화면면(z = 0)과 만나는 위치(mm). 그 점이 화면에 그려지는 위치다.
export function projectToScreen(eye, p) {
  const s = eye.z / (eye.z - p.z);
  return { x: eye.x + s * (p.x - eye.x), y: eye.y + s * (p.y - eye.y) };
}

// 화면 떨림이 j(1 px) 이하가 되는 최대 깊이. D: 눈–화면 거리, sigma: 눈 위치 떨림.
export function depthLimits(D, sigma, j) {
  return {
    behind: sigma <= j ? Infinity : (D * j) / (sigma - j),
    front: (D * j) / (sigma + j),
  };
}
