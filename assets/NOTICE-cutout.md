# Third-party notices — background cutter

The sticker and emoji cutter runs two open-source pieces inside the browser.
Nothing is uploaded and nothing is called over the network except these two
files, both served from this site.

## U²-Netp — `assets/models/u2netp.onnx`

- Salient object detection (U²-Net: Going Deeper with Nested U-Structure for
  Salient Object Detection, Qin et al., Pattern Recognition 2020), the small
  "portable" weights.
- Licence: Apache-2.0. Full text in `LICENSE-u2netp.txt`.
- Upstream: https://github.com/xuebinqin/U-2-Net, ONNX conversion as shipped by
  https://github.com/danielgatis/rembg (4,574,861 bytes,
  sha256 309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8).
- Input 1x3x320x320, RGB, divided by 255 then ImageNet mean/std. The first
  output is the fused saliency map.

## onnxruntime-web 1.20.1 — `assets/ort/`

- MIT. Full text in `LICENSE-onnxruntime.txt`.
- Only the wasm build is shipped: `ort.wasm.min.js` (49 KB), the loader
  `ort-wasm-simd-threaded.mjs` (25 KB) and `ort-wasm-simd-threaded.wasm`
  (11.2 MB). Single-threaded, because the site is not cross-origin isolated.

Together: 15.8 MB, downloaded the first time somebody taps "cut out" and kept
in the service worker's `nokveth-cutter-v1` cache after that.
