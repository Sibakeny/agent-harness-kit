#!/usr/bin/env python3
"""Draw the app's icon as a PNG with the standard library only.

    python3 scripts/make_icon.py [size]      (default 256; writes assets/icon.png)

The drawing is assets/icon.svg. Its shapes are read from that file and painted
in their order, so the two pictures cannot part ways. Only what the file uses
is known here: rectangles (with round corners), circles, polygons that cover
one stretch of any line, a `#rrggbb` fill, and a stroke on a rectangle or a
circle. Anything else in the file is an error, not a guess.
"""
from __future__ import annotations

import math
import re
import struct
import sys
import zlib
from pathlib import Path
from xml.etree import ElementTree

ASSETS = Path(__file__).resolve().parent.parent / "assets"
OUTSIDE = (255, 255, 255)
SAMPLES = 8  # points looked at across a pixel, each way; their average makes the edges smooth
KNOWN = {
    "rect": {"x", "y", "width", "height", "rx", "fill", "stroke", "stroke-width"},
    "circle": {"cx", "cy", "r", "fill", "stroke", "stroke-width"},
    "polygon": {"points", "fill"},
}


def shapes(svg: str) -> tuple[float, list]:
    """The side of the drawing's square, and what to paint in order: a colour, and where it lies on a line."""
    root = ElementTree.fromstring(svg)
    left, top, side, height = (float(number) for number in root.get("viewBox", "0 0 0 0").split())
    if (left, top) != (0, 0) or side != height or side <= 0:
        raise ValueError("the viewBox is not a square that starts at 0 0")
    paints = []
    for node in root:
        kind = node.tag.rpartition("}")[2]
        if kind == "title":
            continue
        if kind not in KNOWN or not set(node.keys()) <= KNOWN[kind] or len(node):
            raise ValueError(f"not a shape this script can draw: {kind} with {', '.join(sorted(node.keys()))}")
        if kind == "polygon":
            numbers = [float(number) for number in node.get("points", "").replace(",", " ").split()]
            paints.append((colour(node.get("fill")), polygon(list(zip(numbers[::2], numbers[1::2])))))
            continue
        get = {name: float(node.get(name, 0)) for name in KNOWN[kind] - {"fill", "stroke"}}
        if kind == "circle":
            r = get["r"]
            x, y, wide, high, corner = get["cx"] - r, get["cy"] - r, 2 * r, 2 * r, r
        else:
            x, y, wide, high, corner = get["x"], get["y"], get["width"], get["height"], get["rx"]
        if not 0 <= corner <= min(wide, high) / 2:
            raise ValueError("a corner rounder than half the side it is on")
        if ("stroke" in node.keys()) != ("stroke-width" in node.keys()):
            raise ValueError("a stroke needs both a colour and a width")
        half = 0.0
        if node.get("stroke"):  # it lies half outside the outline and half inside: paint the outer shape, then the inner
            half = get["stroke-width"] / 2
            paints.append((colour(node.get("stroke")), box(x - half, y - half, wide + 2 * half, high + 2 * half, corner + half if corner else 0)))
        paints.append((colour(node.get("fill")), box(x + half, y + half, wide - 2 * half, high - 2 * half, max(0, corner - half))))
    return side, paints


def colour(text: str | None) -> tuple[int, int, int]:
    if not re.fullmatch(r"#[0-9a-f]{6}", text or ""):
        raise ValueError(f"not a colour this script can paint: {text}")
    return tuple(bytes.fromhex(text[1:]))


def box(x: float, y: float, wide: float, high: float, corner: float):
    """A rectangle with round corners. A circle is one whose corners meet."""
    def stretch(at: float) -> tuple[float, float] | None:
        if not y <= at < y + high:
            return None
        deep = min(corner, max(y + corner - at, at - (y + high - corner), 0))  # how far into the rounded part this line is
        cut = corner - math.sqrt(corner * corner - deep * deep)
        return x + cut, x + wide - cut
    return stretch


def polygon(points: list[tuple[float, float]]):
    """A shape that covers one stretch of any line: a line meets its outline twice, or not at all."""
    edges = list(zip(points, points[1:] + points[:1]))

    def stretch(at: float) -> tuple[float, float] | None:
        crossed = [ax + (at - ay) * (bx - ax) / (by - ay) for (ax, ay), (bx, by) in edges if min(ay, by) <= at < max(ay, by)]
        if len(crossed) > 2:
            raise ValueError("a polygon with a notch: a line meets its outline more than twice")
        return (min(crossed), max(crossed)) if crossed else None
    return stretch


def pixels(svg: str, size: int) -> bytes:
    """The drawing as a PNG holds it: for each row a filter byte, then red, green and blue of each pixel."""
    side, paints = shapes(svg)
    colours = [OUTSIDE, *(paint for paint, _stretch in paints)]
    across = size * SAMPLES

    def sample(place: float) -> int:
        """The first point looked at that is not left of `place`."""
        return min(across, max(0, math.ceil(place * across / side - 0.5)))

    def line(number: int) -> bytes:
        """Which colour each point of one line has. Later shapes cover earlier ones."""
        points = bytearray(across)
        for index, (_paint, stretch) in enumerate(paints, 1):
            found = stretch((number + 0.5) * side / across)
            if found:
                start, end = sample(found[0]), sample(found[1])
                points[start:end] = bytes([index]) * (end - start)
        return bytes(points)

    rows, mixed = bytearray(), {}
    for top in range(0, across, SAMPLES):
        lines = [line(number) for number in range(top, top + SAMPLES)]
        rows.append(0)  # filter type: none
        for left in range(0, across, SAMPLES):
            points = b"".join([one[left:left + SAMPLES] for one in lines])
            if points not in mixed:
                mixed[points] = bytes(round(sum(colours[point][part] for point in points) / len(points)) for part in range(3))
            rows += mixed[points]
    return bytes(rows)


def png(size: int, rows: bytes) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)  # 8-bit RGB, no alpha
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def main(argv: list[str]) -> int:
    size = int(argv[1]) if len(argv) > 1 else 256
    if size < 16 or size > 2048:
        print("size is between 16 and 2048", file=sys.stderr)
        return 2
    target = ASSETS / "icon.png"
    target.write_bytes(png(size, pixels((ASSETS / "icon.svg").read_text(encoding="utf-8"), size)))
    print(f"wrote {target} ({size}x{size})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
