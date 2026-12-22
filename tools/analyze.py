# logs/*.jsonl 측정값 요약: 처리 시간, fps, 단계별 머리 이동, 정지 떨림 σ, 깊이 한계, 막대 화면 변화.
# 실행: python3 tools/analyze.py [로그 파일]  (생략하면 가장 최근 파일)
# 새로고침하면 t가 0부터 다시 시작하므로 세션을 나누고, 안내 측정 단계가 있는 마지막 세션을 쓴다.
import json
import pathlib
import statistics as st
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
J_MM = 290.3 / 2560  # 1 px 허용 떨림
STEPS = ["ready", "still", "slow", "fast", "vertical", "depth"]

path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else max((ROOT / "logs").glob("*.jsonl"))
allrows = [json.loads(line) for line in path.open()]
cuts = [0] + [i for i in range(1, len(allrows)) if allrows[i]["t"] < allrows[i - 1]["t"] - 1] + [len(allrows)]
sessions = [allrows[a:b] for a, b in zip(cuts, cuts[1:])]
session = next((s for s in reversed(sessions) if any(r.get("label") == "still" for r in s)), sessions[-1])

cam = [r for r in session if r.get("kind", "cam") == "cam"]
ok = [r for r in cam if r["found"] and not r.get("rejected")]
renders = [r for r in session if r.get("kind") == "render"]
med = lambda k, rs=ok: st.median(r[k] for r in rs if r.get(k) is not None)

print(f"{path.name} 세션 {sessions.index(session) + 1}/{len(sessions)}: 카메라 {len(cam)}행(검출 {len(ok) / len(cam):.1%}, "
      f"거름 {sum(1 for r in cam if r.get('rejected'))}), 렌더 {len(renders)}행, 길이 {cam[-1]['t'] - cam[0]['t']:.1f}초")
print(f"추론 {med('inferMs'):.1f} ms, 프레임 간격 {med('frameDt'):.1f} ms ({1000 / med('frameDt'):.1f} fps), "
      f"캡처→표시 추정 {med('pipeMs'):.1f} ms, 눈–화면 z {med('rawZ'):.0f} mm")

print("\n단계별 머리 이동(원값, mm)과 고개 회전")
for lab in STEPS:
    g = [r for r in ok if r.get("label") == lab]
    if not g:
        continue
    rng = lambda k: max(r[k] for r in g) - min(r[k] for r in g)
    yaw = [abs(r["pose"]["yaw"]) * 57.2958 for r in g if r.get("pose")]
    print(f"  {lab:8s} {len(g):3d}행  x 범위 {rng('rawX'):6.1f}  y 범위 {rng('rawY'):6.1f}  z 범위 {rng('rawZ'):6.1f}  "
          f"|yaw| 중앙 {st.median(yaw):4.1f}° 최대 {max(yaw):4.1f}°")


def windows(rs, sec=1.0):
    i, out = 0, []
    while i < len(rs):
        w = [r for r in rs[i:] if r["t"] - rs[i]["t"] < sec]
        if len(w) >= 20:
            out.append(w)
        i += max(len(w), 1)
    return out


# 정지 떨림: 'still' 단계를 1초 창으로 나눠 창별 표준편차의 중앙값(창 사이의 느린 자세 이동은 떨림이 아니다)
still = windows([r for r in ok if r.get("label") == "still"])
sigma = lambda k: st.median(st.stdev(r[k] for r in w) for w in still)
print(f"\n정지 떨림 σ (mm, 1초 창 {len(still)}개 중앙값)")
print("  원값   x {:.3f}  y {:.3f}  z {:.3f}".format(sigma("rawX"), sigma("rawY"), sigma("rawZ")))
print("  필터후 x {:.3f}  y {:.3f}  z {:.3f}".format(sigma("x"), sigma("y"), sigma("z")))
D, s = med("rawZ", [r for w in still for r in w]), max(sigma("x"), sigma("y"))
behind = float("inf") if s <= J_MM else D * J_MM / (s - J_MM)
print(f"깊이 한계(필터 후 σ {s:.3f} mm, D {D:.0f} mm): 화면 뒤 {behind:.1f} mm, 화면 앞 {D * J_MM / (s + J_MM):.1f} mm")

if renders:
    print("\n가운데 막대(z −150~+60 mm)의 화면 위 모습, 단계별")
    for lab in STEPS:
        c = [r["rods"][0] for r in renders if r.get("label") == lab]
        if not c:
            continue
        span = lambda k, sub: max(p[k][sub] for p in c) - min(p[k][sub] for p in c)
        print(f"  {lab:8s} 앞끝 이동 x {span('front', 'x'):5.1f} y {span('front', 'y'):5.1f} mm, "
              f"뒤끝 이동 x {span('back', 'x'):5.1f} y {span('back', 'y'):5.1f} mm, "
              f"기울기 {min(p['angleDeg'] for p in c):4.0f}°~{max(p['angleDeg'] for p in c):4.0f}°, "
              f"화면 위 길이 {min(p['lengthMm'] for p in c):5.1f}~{max(p['lengthMm'] for p in c):5.1f} mm")
