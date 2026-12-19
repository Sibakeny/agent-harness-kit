#!/usr/bin/env python3
"""Draw the app's icon as a PNG with the standard library only.

    python3 scripts/make_icon.py [size]      (default 256; writes assets/icon.png)

The drawing is the one in assets/icon.svg: a dark rounded square, three nodes
and two lines from the top node to the lower two, the lower-left one lit as
"running". It is rasterized here by hand (filled circles, thick lines, a
rounded rectangle), so no image library is needed to rebuild it.
"""
from __future__ import annotations

import struct
import sys
import zlib
from pathlib import Path

BACKGROUND = (24, 30, 46)
LINE = (120, 140, 200)
NODE = (190, 200, 230)
RUNNING = (96, 210, 160)
CORNER = 0.18  # of the side

# Positions as fractions of the side: the parent at the top, two children below.
PARENT = (0.50, 0.30)
LEFT = (0.28, 0.70)
RIGHT = (0.72, 0.70)
NODE_RADIUS = 0.11
LINE_WIDTH = 0.045


def draw(size: int) -> bytes:
    """The PNG bytes of an icon `size` pixels square."""
    rows = []
    for y in range(size):
        row = bytearray([0])  # filter type: none
        for x in range(size):
            row += bytes(pixel(x + 0.5, y + 0.5, size))
        rows.append(bytes(row))
    return png(size, size, b"".join(rows))


def pixel(x: float, y: float, size: float) -> tuple[int, int, int]:
    """The colour at one point. Later shapes cover earlier ones."""
    if not in_rounded_square(x, y, size):
        return (255, 255, 255)
    colour = BACKGROUND
    for end in (LEFT, RIGHT):
        if near_segment(x, y, PARENT, end, LINE_WIDTH * size / 2, size):
            colour = LINE
    for centre, fill in ((PARENT, NODE), (RIGHT, NODE), (LEFT, RUNNING)):
        cx, cy = centre[0] * size, centre[1] * size
        if (x - cx) ** 2 + (y - cy) ** 2 <= (NODE_RADIUS * size) ** 2:
            colour = fill
        elif (x - cx) ** 2 + (y - cy) ** 2 <= (NODE_RADIUS * size + 1.5) ** 2:
            colour = blend(colour, fill, 0.5)  # a soft edge
    return colour


def in_rounded_square(x: float, y: float, size: float) -> bool:
    r = CORNER * size
    inner_x = min(max(x, r), size - r)
    inner_y = min(max(y, r), size - r)
    return (x - inner_x) ** 2 + (y - inner_y) ** 2 <= r * r


def near_segment(x: float, y: float, a: tuple, b: tuple, half_width: float, size: float) -> bool:
    ax, ay, bx, by = a[0] * size, a[1] * size, b[0] * size, b[1] * size
    dx, dy = bx - ax, by - ay
    length_squared = dx * dx + dy * dy
    t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / length_squared))
    px, py = ax + t * dx, ay + t * dy
    return (x - px) ** 2 + (y - py) ** 2 <= half_width * half_width


def blend(under: tuple, over: tuple, amount: float) -> tuple[int, int, int]:
    return tuple(int(round(u * (1 - amount) + o * amount)) for u, o in zip(under, over))


def png(width: int, height: int, raw: bytes) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)  # 8-bit RGB, no alpha
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def main(argv: list[str]) -> int:
    size = int(argv[1]) if len(argv) > 1 else 256
    if size < 16 or size > 2048:
        print("size is between 16 and 2048", file=sys.stderr)
        return 2
    target = Path(__file__).resolve().parent.parent / "assets" / "icon.png"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(draw(size))
    print(f"wrote {target} ({size}x{size})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
