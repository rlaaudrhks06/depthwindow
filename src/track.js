// 카메라 → 눈 위치(mm, 화면 좌표). 순수 계산 함수와 런타임 추적기를 함께 둔다.

export const IRIS = { a: 468, b: 473 };
export const CARD_MM = 85.6;
export const IRIS_MM = 11.7; // 성인 홍채 지름 평균(개인차 ±0.5 mm)
// 홍채 테두리 4점(중심 다음 번호 4개). 실기에서 미리보기로 위치를 확인한다.
export const IRIS_RING = { a: [469, 470, 471, 472], b: [474, 475, 476, 477] };
// f 기본값: 1280 px 가로에서 가로 화각 약 61°(대각 약 70°). 참고 구현들은 60°를 가정한다. 보정 전 추정값.
export const DEFAULT_CAL = { f: 1080, ipdMm: 63, deltaMm: 94.35, panelMm: { w: 290.3, h: 188.7 } };

// Matrix.data는 열 우선이다.
export function yawFromMatrix(data) {
  return Math.atan2(data[8], data[10]);
}

// 머리 자세: R = Ry(yaw)·Rx(pitch)·Rz(roll) 분해(라디안)와 이동량(MediaPipe 얼굴 모델 단위, cm).
// Rij = data[j * 4 + i] (열 우선)
export function poseFromMatrix(d) {
  return {
    yaw: Math.atan2(d[8], d[10]),
    pitch: Math.asin(-d[9]),
    roll: Math.atan2(d[1], d[5]),
    tx: d[12], ty: d[13], tz: d[14],
  };
}

// a, b: 두 홍채 중심(영상 픽셀). 영상은 반전하지 않은 원본 기준이다.
// pick: 'mid'(두 눈 중점) | 'right' | 'left'(관람자 기준). 원본 영상에서 x가 작은 쪽이 관람자의 오른눈이다.
export function eyeFromIris(a, b, img, cal, yaw = 0, pick = 'mid') {
  const ipdPx = Math.hypot(a.x - b.x, a.y - b.y);
  const z = (cal.f * cal.ipdMm * Math.cos(yaw)) / ipdPx;
  const [r, l] = a.x < b.x ? [a, b] : [b, a];
  const p = pick === 'right' ? r : pick === 'left' ? l : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const u = p.x - img.w / 2;
  const v = p.y - img.h / 2;
  return { x: (-u * z) / cal.f, y: cal.deltaMm - (v * z) / cal.f, z };
}

// 테두리 4점에서 마주 보는 두 쌍(0–2, 1–3) 중 긴 쪽. 세로는 눈꺼풀에 가려 짧게 나온다.
export function irisDiameterPx(p) {
  return Math.max(Math.hypot(p[0].x - p[2].x, p[0].y - p[2].y), Math.hypot(p[1].x - p[3].x, p[1].y - p[3].y));
}

// 눈 간격(mm) = 홍채 지름(mm) × 눈 간격 px / 홍채 지름 px. 같은 깊이의 두 길이 비율이라 초점거리가 지워진다.
export function ipdFromIris(ipdPx, irisPx) {
  return (IRIS_MM * ipdPx) / irisPx;
}

export function calibrate({ cardPx, distanceMm, ipdPx }) {
  const f = (cardPx * distanceMm) / CARD_MM;
  return { f, ipdMm: (ipdPx * distanceMm) / f };
}

// lensFromTopMm: 활성 영역 윗변에서 렌즈 중심까지, 위가 +.
export function cameraOffset(panelMm, lensFromTopMm) {
  return panelMm.h / 2 + lensFromTopMm;
}

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export async function startTracker(video, onSample) {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  const fileset = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
  const landmarker = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFacialTransformationMatrixes: true,
  });

  let last = null;
  const step = (now, meta) => {
    const t0 = performance.now();
    const res = landmarker.detectForVideo(video, now);
    const img = { w: video.videoWidth, h: video.videoHeight };
    const face = res.faceLandmarks?.[0];
    const sample = {
      t: now / 1000,
      inferMs: performance.now() - t0,
      frameDt: last === null ? 0 : now - last,
      found: Boolean(face),
      img,
      meta,
    };
    last = now;
    if (face) {
      const px = (i) => ({ x: face[i].x * img.w, y: face[i].y * img.h });
      sample.a = px(IRIS.a);
      sample.b = px(IRIS.b);
      sample.irisPx = (irisDiameterPx(IRIS_RING.a.map(px)) + irisDiameterPx(IRIS_RING.b.map(px))) / 2;
      sample.ring = [...IRIS_RING.a, ...IRIS_RING.b].map(px);
      const m = res.facialTransformationMatrixes?.[0]?.data;
      sample.pose = m ? poseFromMatrix(m) : null;
      sample.yaw = sample.pose ? sample.pose.yaw : 0;
    }
    onSample(sample);
    video.requestVideoFrameCallback(step);
  };
  video.requestVideoFrameCallback(step);
  return { settings: stream.getVideoTracks()[0].getSettings() };
}
