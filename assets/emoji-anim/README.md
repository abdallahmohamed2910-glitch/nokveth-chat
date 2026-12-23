# assets/emoji-anim — self-hosted animated emoji

Animated WebP replacements for the 746 remote animated PNGs the picker used to
load from media.githubusercontent.com. Each source was a 256x256 animated PNG of
about 2 MB; each file here is 72x72 and under 20 KB.

## manifest.json

    {
      "version": 1,
      "base": "assets/emoji-anim/",
      "count": 746,
      "entries": {
        "1f980": {
          "char": "🦀",
          "file": "1f980.webp",
          "still": "sprite",
          "animated": true,
          "frames": 31,
          "frames_source": 61,
          "bytes": 19670,
          "width": 72,
          "height": 72
        }
      }
    }

- `key` is the same hex codepoint key `assets/anim-index.js` uses (ZWJ
  sequences keep the `-200d-` form).
- `file` is relative to `base`, which is relative to the site root.
- `still` is the fallback the picker already has for that key: `"sprite"` means
  the static tile in `assets/emoji-sprite.webp` that the cell already renders.
  If the WebP is missing or fails to load, put that tile back.
- `frames_source` is how many frames the upstream PNG had; `frames` is what
  this file has (about half, see below).

## anim-index.js

`assets/anim-index.js` keeps its original shape and keys, only the values
changed:

    window.NOK_APNG={"1f300":"assets/emoji-anim/1f300.webp", ...};

It is same-origin, so the page's CSP needs no change and no proxy is involved.

## How the files were made

- Source: the URLs in the old `anim-index.js` (microsoft/fluentui-emoji-animated).
- Downscaled to 72px on the long side (Lanczos), re-timed to 12 fps by keeping
  every second frame and doubling its duration, so the loop length is unchanged.
- Alpha quantised to 16, 4 or 2 levels, whichever fit the size budget; lossy
  WebP, quality 10-30 chosen per file.
- Every file was decoded back and checked: it opens, it has more than one frame
  where the source had more than one, it is at most 72x72 and at most 20 KB.
