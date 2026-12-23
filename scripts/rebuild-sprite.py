#!/usr/bin/env python3
"""Rebuild assets/emoji-sprite.webp from assets/emoji-data.js.

The picker finds a tile by its index in window.NOK_EMOJI (POS in emoji.js), so
the sprite has to be built from exactly that array, in that order. Any change
to emoji-data.js (an emoji added or removed) needs this run afterwards, or every
tile after the change draws its neighbour's picture.

    python3 rebuild-sprite.py /path/to/repo
"""
import json, math, os, re, sys
from PIL import Image

COLS, TILE = 48, 64

def main(root):
    data = os.path.join(root, 'assets/emoji-data.js')
    src = open(data, encoding='utf-8').read()
    entries = json.loads(re.search(r'window\.NOK_EMOJI=(\[.*?\]);', src, re.S).group(1))
    hexes = [str(e['i']).replace('.png', '') for e in entries]
    rows = math.ceil(len(hexes) / COLS)
    sheet = Image.new('RGBA', (COLS * TILE, rows * TILE), (0, 0, 0, 0))
    for i, h in enumerate(hexes):
        p = os.path.join(root, 'assets/emoji', h + '.png')
        im = Image.open(p).convert('RGBA')
        if im.size != (TILE, TILE):
            im = im.resize((TILE, TILE), Image.LANCZOS)
        sheet.paste(im, ((i % COLS) * TILE, (i // COLS) * TILE))
    out = os.path.join(root, 'assets/emoji-sprite.webp')
    sheet.save(out, quality=92, method=6)
    print(f'{len(hexes)} tiles, {sheet.size[0]}x{sheet.size[1]}, {os.path.getsize(out)/1048576:.2f} MB -> {out}')

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
