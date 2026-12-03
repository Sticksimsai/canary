# Explainer film source

Hand-drawn with rough.js on a canvas, rendered frame by frame with Playwright, soundtrack synthesised in `audio.py`.

```
npm i roughjs @fontsource/caveat @fontsource/bricolage-grotesque
python3 -m http.server 8765 &
python3 audio.py && python3 render.py   # writes parts/*.mp4 + audio.wav
```
