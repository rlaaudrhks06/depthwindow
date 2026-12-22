// 측정 표시: 이동 통계, CSV, 보정 저장(순수) / HUD 렌더링(런타임).

export class RollingStats {
  constructor(windowSec = 1) {
    this.windowSec = windowSec;
    this.buf = [];
  }

  push(t, v) {
    this.buf.push([t, v]);
    while (t - this.buf[0][0] > this.windowSec) this.buf.shift();
  }

  std() {
    const n = this.buf.length;
    if (n < 2) return 0;
    const mean = this.buf.reduce((s, [, v]) => s + v, 0) / n;
    return Math.sqrt(this.buf.reduce((s, [, v]) => s + (v - mean) ** 2, 0) / (n - 1));
  }

  rate() {
    const n = this.buf.length;
    if (n < 2) return 0;
    return (n - 1) / (this.buf[n - 1][0] - this.buf[0][0]);
  }
}

export const CSV_FIELDS = ['t', 'label', 'rawX', 'rawY', 'rawZ', 'x', 'y', 'z', 'inferMs', 'frameDt'];

export function toCsv(rows) {
  return [CSV_FIELDS.join(','), ...rows.map((r) => CSV_FIELDS.map((k) => r[k] ?? '').join(','))].join('\n');
}

// 안내 측정 순서. axis: 머리를 움직일 축, amp: 진폭(mm), hz: 왕복 빈도. 단계 label이 기록에 붙는다.
export const PROTOCOL = [
  { label: 'ready', sec: 3, text: '편하게 앉아 화면 가운데를 보세요' },
  { label: 'still', sec: 10, text: '가만히 — 움직이지 마세요' },
  { label: 'slow', sec: 12, text: '화면 가운데를 보면서 머리를 좌우로 천천히 옮기세요 — 빈 원을 대략 따라가면 됩니다', axis: 'x', amp: 80, hz: 0.25 },
  { label: 'fast', sec: 10, text: '화면 가운데를 보면서 머리를 좌우로 빠르게 옮기세요 — 빈 원을 대략 따라가면 됩니다', axis: 'x', amp: 80, hz: 0.6 },
  { label: 'vertical', sec: 10, text: '화면 가운데를 보면서 머리를 위아래로 옮기세요 — 빈 원을 대략 따라가면 됩니다', axis: 'y', amp: 50, hz: 0.3 },
  { label: 'depth', sec: 12, text: '화면 가운데를 보면서 머리를 앞뒤로 옮기세요 — 왼쪽이 가까이, 오른쪽이 멀리', axis: 'z', amp: 80, hz: 0.2 },
];

export function protocolAt(elapsedSec) {
  let t = elapsedSec;
  for (const step of PROTOCOL) {
    if (t < step.sec) {
      return { step, remain: step.sec - t, target: step.axis ? step.amp * Math.sin(2 * Math.PI * step.hz * t) : 0 };
    }
    t -= step.sec;
  }
  return null;
}

const CAL_KEY = 'depthwindow.cal';

export function loadCal(storage, fallback) {
  const raw = storage.getItem(CAL_KEY);
  return raw ? JSON.parse(raw) : fallback;
}

export function saveCal(storage, cal) {
  storage.setItem(CAL_KEY, JSON.stringify(cal));
}

const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '∞');
const f3 = (v) => v.toFixed(3);

export function formatStats(s) {
  return [
    `카메라 ${s.camFps.toFixed(0)} fps (설정 ${s.settingsFps ?? '-'})  렌더 ${s.renderFps.toFixed(0)} fps  추론 ${s.inferMs.toFixed(1)} ms`,
    s.found ? `눈 x ${f1(s.eye.x)}  y ${f1(s.eye.y)}  z ${f1(s.eye.z)} mm  yaw ${f1(s.yawDeg)}°` : '추적 상실',
    `떨림 σ(필터 후) x ${f3(s.sigma.x)}  y ${f3(s.sigma.y)}  z ${f3(s.sigma.z)} mm`,
    `떨림 σ(원값)   x ${f3(s.sigmaRaw.x)}  y ${f3(s.sigmaRaw.y)} mm`,
    `깊이 한계(1 px)  화면 뒤 ${f1(s.limits.behind)} mm  화면 앞 ${f1(s.limits.front)} mm`,
    `캡처→표시 추정 ${s.pipeMs === null ? '제공 안 됨' : `${s.pipeMs.toFixed(1)} ms`}  걸러낸 프레임 ${s.rejected ?? 0}`,
    s.recLabel ? `녹화 중: ${s.recLabel} (${s.recCount}행)` : '',
  ].join('\n');
}

export function downloadCsv(rows, filename) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}
