# depthwindow

> Turns a flat laptop screen into a window with depth, using only the webcam

[한국어](README.ko.md)

The page follows your eyes with the webcam and redraws the 3D scene from where you are looking. Move your head and the scene shifts like the view through a real window. No glasses or extra hardware are needed.

This is a personal experiment, tuned for a 13.6-inch MacBook Air (M2) and one viewer.

## Run

Chrome, Python 3 and a webcam are required. The first load needs internet access to fetch three.js and the MediaPipe model.

```bash
python3 tools/serve.py
```

Open `http://localhost:8001`, allow the camera, then press the full screen button. Stay still for about a second while the view centers on you.

| Key | Action |
|---|---|
| `H` | Hide or show the panel |
| `R` | Center the view again |
| `P` | Switch between the adjusted and the physical viewpoint |
| `E` | Change the reference eye |

## How it works

1. MediaPipe finds both irises, and the distance between them gives the eye position in millimetres.
2. A One Euro filter removes jitter, and frames where tracking breaks are dropped.
3. three.js renders with an off-axis projection that matches the physical screen to the eye position.

## Structure

| File | Role |
|---|---|
| `index.html` | Page and control panel |
| `src/track.js` | Camera to eye position |
| `src/filter.js` | Jitter filter, broken frame rejection |
| `src/view.js` | Off-axis projection, depth limits |
| `src/scene.js` | 3D scene |
| `src/hud.js` | Calibration, measurements, CSV |
| `tools/` | Local server, log summary |

## Test

```bash
npm test
```

## Privacy

Camera images are processed in the browser and are never sent or saved. The local server writes measurements such as eye position to `logs/`, which git ignores.
