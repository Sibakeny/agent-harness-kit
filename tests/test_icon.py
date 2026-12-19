"""scripts/make_icon.py: the PNG that the store and the dashboard show is the drawing in assets/icon.svg."""
import importlib.util
import struct
import unittest
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("make_icon", ROOT / "scripts" / "make_icon.py")
make_icon = importlib.util.module_from_spec(spec)
spec.loader.exec_module(make_icon)

RED, BLUE, WHITE = (255, 0, 0), (0, 0, 255), (255, 255, 255)


def drawing(inside: str) -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">{inside}</svg>'


def look(rows: bytes, size: int, x: int, y: int) -> tuple[int, ...]:
    """The colour of one pixel."""
    start = y * (1 + 3 * size) + 1 + 3 * x
    return tuple(rows[start:start + 3])


def unpacked(data: bytes) -> bytes:
    """The rows inside a PNG. The packed bytes may differ from one zlib to another; the rows may not."""
    at, packed = 8, b""
    while at < len(data):
        length, kind = struct.unpack(">I4s", data[at:at + 8])
        if kind == b"IDAT":
            packed += data[at + 8:at + 8 + length]
        at += 12 + length
    return zlib.decompress(packed)


class IconTest(unittest.TestCase):
    def test_the_committed_png_is_the_committed_drawing(self):
        svg = (ROOT / "assets" / "icon.svg").read_text(encoding="utf-8")
        png = (ROOT / "assets" / "icon.png").read_bytes()
        same = unpacked(png) == make_icon.pixels(svg, 512)
        self.assertTrue(same, "assets/icon.png is not the drawing: run `python3 scripts/make_icon.py 512`")

    def test_a_later_shape_covers_an_earlier_one_and_outside_is_white(self):
        rows = make_icon.pixels(drawing('<circle cx="8" cy="8" r="8" fill="#ff0000"/><polygon points="8,4 12,12 4,12" fill="#0000ff"/>'), 16)
        self.assertEqual([look(rows, 16, 0, 0), look(rows, 16, 8, 1), look(rows, 16, 8, 10), look(rows, 16, 15, 15)], [WHITE, RED, BLUE, WHITE])

    def test_a_stroke_lies_half_outside_the_outline_and_half_inside(self):
        rows = make_icon.pixels(drawing('<rect x="4" y="4" width="8" height="8" fill="#ff0000" stroke="#0000ff" stroke-width="2"/>'), 16)
        self.assertEqual([look(rows, 16, x, 8) for x in (2, 3, 4, 5, 10, 11, 12, 13)], [WHITE, BLUE, BLUE, RED, RED, BLUE, BLUE, WHITE])

    def test_an_edge_through_a_pixel_is_a_mix_of_both_sides(self):
        rows = make_icon.pixels(drawing('<rect x="0" y="0" width="8.5" height="16" fill="#0000ff"/>'), 16)
        self.assertEqual([look(rows, 16, 7, 8), look(rows, 16, 8, 8), look(rows, 16, 9, 8)], [BLUE, (128, 128, 255), WHITE])

    def test_what_it_cannot_draw_is_an_error_not_a_guess(self):
        for shape in (
            '<path d="M0 0L16 16" fill="#000000"/>',
            '<rect x="0" y="0" width="8" height="8" fill="#000000" opacity="0.5"/>',
            '<circle cx="8" cy="8" r="4" fill="none" stroke="#000000" stroke-width="2"/>',
            '<g><rect x="0" y="0" width="8" height="8" fill="#000000"/></g>',
            '<polygon points="0,0 16,0 16,16 12,16 8,4 4,16 0,16" fill="#000000"/>',  # a notch from below
            '<rect x="0" y="0" width="8" height="8" rx="5" fill="#000000"/>',
            '<rect x="0" y="0" width="8" height="8" fill="#000000" stroke="#ffffff"/>',
        ):
            with self.subTest(shape=shape), self.assertRaises(ValueError):
                make_icon.pixels(drawing(shape), 16)


if __name__ == "__main__":
    unittest.main()
