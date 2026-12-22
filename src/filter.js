// One Euro 필터 (Casiez, Roussel, Vogel 2012). 시간은 초 단위.

export class OneEuro {
  constructor({ minCutoff = 1, beta = 0, dCutoff = 1 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.reset();
  }

  reset() {
    this.x = null;
    this.dx = 0;
    this.t = null;
  }

  filter(value, t) {
    if (this.x === null) {
      this.x = value;
      this.t = t;
      return value;
    }
    const dt = t - this.t;
    if (dt <= 0) return this.x;
    this.t = t;
    const alpha = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff) / dt);
    this.dx += alpha(this.dCutoff) * ((value - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (value - this.x);
    return this.x;
  }
}

export class Vec3Filter {
  constructor(opts) {
    this.fx = new OneEuro(opts);
    this.fy = new OneEuro(opts);
    this.fz = new OneEuro(opts);
  }

  filter(p, t) {
    return { x: this.fx.filter(p.x, t), y: this.fy.filter(p.y, t), z: this.fz.filter(p.z, t) };
  }

  reset() {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
  }
}

// 추적이 순간적으로 깨진 프레임을 거른다.
// ipd: 고개 회전을 보정한 눈 간격(px). 최근 중앙값에서 ratio 넘게 벗어나거나, 눈 위치 속도가 maxSpeed(mm/s)를 넘으면 버린다.
// maxReject번 넘게 연속으로 버리면 실제 자세 변화로 보고 새 값을 기준으로 다시 잡는다.
export class OutlierGate {
  constructor({ window = 15, ratio = 0.35, maxSpeed = 1500, maxReject = 6 } = {}) {
    Object.assign(this, { window, ratio, maxSpeed, maxReject });
    this.ipds = [];
    this.last = null;
    this.rejects = 0;
  }

  accept(ipd, eye, t) {
    const sorted = [...this.ipds].sort((a, b) => a - b);
    const med = sorted[sorted.length >> 1];
    const ipdOk = this.ipds.length < 5 || Math.abs(ipd - med) <= this.ratio * med;
    const speedOk = !this.last || t <= this.last.t
      || Math.hypot(eye.x - this.last.eye.x, eye.y - this.last.eye.y, eye.z - this.last.eye.z) / (t - this.last.t) <= this.maxSpeed;
    if (!(ipdOk && speedOk) && ++this.rejects <= this.maxReject) return false;
    if (this.rejects > this.maxReject) this.ipds = [];
    this.rejects = 0;
    this.ipds.push(ipd);
    if (this.ipds.length > this.window) this.ipds.shift();
    this.last = { eye, t };
    return true;
  }
}
