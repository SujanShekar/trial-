#!/usr/bin/env python3
"""
Long-Range QR Code Strip Generator (2cm x 28cm) with Case Study URL Support.
- Encodes a full case study URL (CASE_STUDY_BASE_URL + number) inside every QR tile
  while visually embedding the case study number digits along the strip.
- Automatically selects the smallest QR version that fits the full URL so it never
  overflows Version 1's 7-byte (H) limit, while staying strictly inside per-block
  Reed-Solomon error correction margins.
- Side black QRs use Error Correction M with 0% error budget used for maximum range.
"""

import argparse
import base64
import copy
import io
import json
import qrcode
from qrcode.constants import ERROR_CORRECT_H, ERROR_CORRECT_M
from PIL import Image, ImageDraw, ImageFont


# =============================================================================
# >>> URL CONFIGURATION — EDIT THIS SECTION TO CHANGE THE CASE STUDY URL <<<
# =============================================================================
CASE_STUDY_BASE_URL = "https://example.com/case-study/PFA-2026-"
# =============================================================================


def build_case_study_url(number_str: str, base_url: str = CASE_STUDY_BASE_URL) -> str:
    """Combine the configured base URL with the trailing case study number."""
    return f"{base_url}{number_str}"


DIGIT_BITMAPS = {
    "0": [
        "####",
        "#..#",
        "#..#",
        "#..#",
        "#..#",
        "#..#",
        "#..#",
        "#..#",
        "####",
    ],
    "1": [
        ".##.",
        "###.",
        ".##.",
        ".##.",
        ".##.",
        ".##.",
        ".##.",
        ".##.",
        "####",
    ],
    "2": [
        "####",
        "...#",
        "...#",
        "...#",
        "####",
        "#...",
        "#...",
        "#...",
        "####",
    ],
    "3": [
        "####",
        "...#",
        "...#",
        "...#",
        ".###",
        "...#",
        "...#",
        "...#",
        "####",
    ],
    "4": [
        "#..#",
        "#..#",
        "#..#",
        "#..#",
        "####",
        "...#",
        "...#",
        "...#",
        "...#",
    ],
    "5": [
        "####",
        "#...",
        "#...",
        "#...",
        "####",
        "...#",
        "...#",
        "...#",
        "####",
    ],
    "6": [
        "####",
        "#...",
        "#...",
        "#...",
        "####",
        "#..#",
        "#..#",
        "#..#",
        "####",
    ],
    "7": [
        "####",
        "...#",
        "...#",
        "..#.",
        "..#.",
        ".#..",
        ".#..",
        ".#..",
        ".#..",
    ],
    "8": [
        "####",
        "#..#",
        "#..#",
        "#..#",
        "####",
        "#..#",
        "#..#",
        "#..#",
        "####",
    ],
    "9": [
        "####",
        "#..#",
        "#..#",
        "#..#",
        "####",
        "...#",
        "...#",
        "...#",
        "####",
    ],
}

QZ_MODULES = 1

ALIGNMENT_PATTERNS = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
    8: [6, 24, 42],
    9: [6, 26, 46],
    10: [6, 28, 50],
}

RS_BLOCKS_H = {
    1: [(26, 9)],
    2: [(44, 16)],
    3: [(35, 13)] * 2,
    4: [(25, 9)] * 4,
    5: [(33, 11)] * 2 + [(34, 12)] * 2,
    6: [(43, 15)] * 4,
    7: [(39, 13)] * 4 + [(40, 14)] * 1,
    8: [(40, 14)] * 4 + [(41, 15)] * 2,
    9: [(36, 12)] * 4 + [(37, 13)] * 4,
    10: [(43, 15)] * 6 + [(44, 16)] * 2,
}


def get_alignment_coords(version: int) -> list[int]:
    """Return alignment pattern coordinates for the given QR version."""
    if version in ALIGNMENT_PATTERNS:
        return ALIGNMENT_PATTERNS[version]
    try:
        from qrcode.util import PATTERN_POSITION_TABLE
        return list(PATTERN_POSITION_TABLE[version - 1])
    except Exception:
        return []


def get_rs_blocks_h(version: int) -> list[tuple[int, int]]:
    """Return list of (total_codewords, data_codewords) per RS block for EC level H."""
    if version in RS_BLOCKS_H:
        return RS_BLOCKS_H[version]
    try:
        from qrcode.base import rs_blocks
        blocks = rs_blocks(version, ERROR_CORRECT_H)
        return [(b.total_count, b.data_count) for b in blocks]
    except Exception as exc:
        raise ValueError(f"Unsupported QR version {version} for RS block calculation.") from exc


def select_qr_version(payload: str) -> int:
    """Find the smallest QR version that fits `payload` at Error Correction H."""
    probe = qrcode.QRCode(version=None, error_correction=ERROR_CORRECT_H, border=0)
    probe.add_data(payload)
    probe.make(fit=True)
    return probe.version


def is_function_module(r: int, c: int, version: int) -> bool:
    """Return True if (r, c) is a reserved function module in the given QR version."""
    size = 17 + 4 * version

    if r <= 8 and c <= 8:
        return True
    if r <= 8 and c >= size - 8:
        return True
    if r >= size - 8 and c <= 8:
        return True

    if r == 6 or c == 6:
        return True

    coords = get_alignment_coords(version)
    for cr in coords:
        for cc in coords:
            if (cr <= 8 and cc <= 8) or (cr <= 8 and cc >= size - 8) or (cr >= size - 8 and cc <= 8):
                continue
            if abs(r - cr) <= 2 and abs(c - cc) <= 2:
                return True

    if version >= 7:
        if r < 6 and size - 11 <= c <= size - 9:
            return True
        if c < 6 and size - 11 <= r <= size - 9:
            return True

    return False


def build_codeword_map(version: int):
    """Map every non-function module (r, c) to (codeword_idx, block_idx)."""
    size = 17 + 4 * version
    blocks = get_rs_blocks_h(version)

    cw_to_block = []
    max_data = max(d for _, d in blocks)
    for i in range(max_data):
        for b_idx, (_, d) in enumerate(blocks):
            if i < d:
                cw_to_block.append(b_idx)
    max_ec = max(t - d for t, d in blocks)
    for i in range(max_ec):
        for b_idx, (t, d) in enumerate(blocks):
            if i < (t - d):
                cw_to_block.append(b_idx)

    block_budgets = {
        b_idx: max(1, ((t - d) // 2) - 2)
        for b_idx, (t, d) in enumerate(blocks)
    }

    coord_to_cw_block = {}
    bit_idx = 0

    col = size - 1
    upward = True
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if upward else range(size)
        for r in rows:
            for c in (col, col - 1):
                if not is_function_module(r, c, version):
                    cw_idx = bit_idx // 8
                    b_idx = cw_to_block[cw_idx] if cw_idx < len(cw_to_block) else None
                    coord_to_cw_block[(r, c)] = (cw_idx, b_idx)
                    bit_idx += 1
        col -= 2
        upward = not upward

    return coord_to_cw_block, block_budgets


def find_safe_digit_positions(version: int, digit_h: int, digit_w: int) -> list[tuple[int, int]]:
    """Find safe (row_offset, col_offset) placements near center aligned to 2-col lanes."""
    size = 17 + 4 * version
    target_r = (size - digit_h) / 2.0
    target_c = (size - digit_w) / 2.0

    min_r = 9 if size - 1 - 9 >= digit_h else 0
    max_r = size - digit_h

    candidates = []
    for c0 in range(9, size - digit_w + 1, 2):
        for r0 in range(min_r, max_r + 1):
            if all(
                not is_function_module(r, c, version)
                for r in range(r0, r0 + digit_h)
                for c in range(c0, c0 + digit_w)
            ):
                dist = abs(r0 - target_r) + abs(c0 - target_c)
                candidates.append((dist, r0, c0))

    candidates.sort(key=lambda item: (item[0], item[1], item[2]))
    return [(r0, c0) for _, r0, c0 in candidates[:6]]


def build_digit_target_map(
    digit: str,
    row_offset: int,
    col_offset: int,
    scale: int = 1,
):
    """Build scaled target module overrides for a single digit at (row_offset, col_offset)."""
    bitmap = DIGIT_BITMAPS[digit]
    h, w = len(bitmap), len(bitmap[0])
    targets = {}

    for dr in range(h):
        for dc in range(w):
            ch = bitmap[dr][dc]
            for sr in range(scale):
                for sc in range(scale):
                    r = row_offset + dr * scale + sr
                    c = col_offset + dc * scale + sc
                    if ch == "#":
                        targets[(r, c)] = (True, 10, True)
                    elif ch == ".":
                        targets[(r, c)] = (False, 8, False)

    return targets


def create_digit_qr_tile(
    payload: str,
    digit: str | None,
    tile_px: int,
    qr_version: int,
    approach: str = "red",
) -> Image.Image:
    """Generate a QR tile for `payload` at `qr_version`."""
    if digit is None:
        qr = qrcode.QRCode(version=qr_version, error_correction=ERROR_CORRECT_M, border=0)
        qr.add_data(payload)
        qr.make(fit=False)
        return render_qr_matrix(qr.modules, {}, tile_px)

    size = 17 + 4 * qr_version
    scale = 2 if size >= 33 else 1
    positions = find_safe_digit_positions(qr_version, 9 * scale, 4 * scale)
    if not positions and scale > 1:
        scale = 1
        positions = find_safe_digit_positions(qr_version, 9, 4)

    if approach == "white":
        qr = qrcode.QRCode(version=qr_version, error_correction=ERROR_CORRECT_H, border=0)
        qr.add_data(payload)
        qr.make(fit=False)
        base_img = render_qr_matrix(qr.modules, {}, tile_px)
        row_off, col_off = positions[0] if positions else (9, 9)
        return apply_white_badge(base_img, digit, tile_px, size, row_off, col_off, 9 * scale, 4 * scale)

    coord_to_cw_block, block_budgets = build_codeword_map(qr_version)
    best_choice = None

    for pos_idx, (row_offset, col_offset) in enumerate(positions):
        targets = build_digit_target_map(digit, row_offset=row_offset, col_offset=col_offset, scale=scale)
        for mask in range(8):
            qr = qrcode.QRCode(
                version=qr_version,
                error_correction=ERROR_CORRECT_H,
                border=0,
                mask_pattern=mask,
            )
            qr.add_data(payload)
            qr.make(fit=False)
            native_modules = qr.modules

            block_cw_gain: dict[int, dict[int, int]] = {}
            for (r, c), (target_bit, priority, _) in targets.items():
                if native_modules[r][c] != target_bit:
                    cw_idx, b_idx = coord_to_cw_block[(r, c)]
                    if b_idx is None:
                        continue
                    cw_map = block_cw_gain.setdefault(b_idx, {})
                    cw_map[cw_idx] = cw_map.get(cw_idx, 0) + priority

            approved_cws = set()
            unmet_score = 0
            for b_idx, cw_map in block_cw_gain.items():
                budget = block_budgets[b_idx]
                ranked = sorted(cw_map.items(), key=lambda item: item[1], reverse=True)
                approved_cws.update(cw for cw, _ in ranked[:budget])
                unmet_score += sum(score for _, score in ranked[budget:])

            rank_key = (unmet_score, len(approved_cws), pos_idx)
            if best_choice is None or rank_key < best_choice[0]:
                best_choice = (rank_key, native_modules, approved_cws, targets)

    _, base_modules, approved_cws, best_targets = best_choice
    modified_modules = copy.deepcopy(base_modules)
    active_targets = {}

    for (r, c), (target_bit, priority, is_red_stroke) in best_targets.items():
        cw_idx, b_idx = coord_to_cw_block[(r, c)]
        if base_modules[r][c] == target_bit or b_idx is None or cw_idx in approved_cws:
            modified_modules[r][c] = target_bit
            active_targets[(r, c)] = (target_bit, priority, is_red_stroke)

    return render_qr_matrix(modified_modules, active_targets, tile_px)


def apply_white_badge(
    base_img: Image.Image,
    digit: str,
    tile_px: int,
    matrix_size: int,
    row_offset: int,
    col_offset: int,
    digit_h: int,
    digit_w: int,
) -> Image.Image:
    """Draw a compact white digit badge inside the safe central region."""
    img = base_img.copy()
    draw = ImageDraw.Draw(img)

    total_mods = matrix_size + 2 * QZ_MODULES
    mod_px = tile_px / total_mods

    bx = round((col_offset + QZ_MODULES) * mod_px)
    by = round((row_offset + QZ_MODULES) * mod_px)
    bw = round(digit_w * mod_px)
    bh = round(digit_h * mod_px)

    draw.rectangle(
        [bx, by, bx + bw - 1, by + bh - 1],
        fill=(255, 255, 255),
        outline=(0, 0, 0),
        width=max(1, round(tile_px * 0.008)),
    )

    font_size = round(bh * 0.80)
    font = None
    for font_name in ["impact.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf", "arial.ttf"]:
        try:
            font = ImageFont.truetype(font_name, font_size)
            break
        except Exception:
            continue
    if font is None:
        font = ImageFont.load_default()

    bbox = draw.textbbox((0, 0), digit, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = bx + (bw - tw) // 2 - bbox[0]
    ty = by + (bh - th) // 2 - bbox[1]
    draw.text((tx, ty), digit, fill=(0, 0, 0), font=font)
    return img


def render_qr_matrix(
    modules: list[list[bool]],
    targets: dict,
    tile_px: int,
) -> Image.Image:
    """Render the QR matrix with high-contrast black modules and crimson embedded digits."""
    matrix_size = len(modules)
    qz = QZ_MODULES
    total_modules = matrix_size + 2 * qz

    mod_px = max(4, round(tile_px / total_modules))
    canvas_px = total_modules * mod_px

    img = Image.new("RGB", (canvas_px, canvas_px), (255, 255, 255))
    draw = ImageDraw.Draw(img)

    COLOR_BLACK = (0, 0, 0)
    COLOR_RED = (145, 0, 16)

    for r in range(matrix_size):
        for c in range(matrix_size):
            if not modules[r][c]:
                continue

            x0 = (c + qz) * mod_px
            y0 = (r + qz) * mod_px
            x1 = x0 + mod_px - 1
            y1 = y0 + mod_px - 1

            is_red_stroke = (r, c) in targets and targets[(r, c)][2]
            fill_color = COLOR_RED if is_red_stroke else COLOR_BLACK
            draw.rectangle([x0, y0, x1, y1], fill=fill_color)

    if canvas_px != tile_px:
        img = img.resize((tile_px, tile_px), Image.Resampling.NEAREST)
    return img


def generate_strip(
    number_str: str,
    output_path: str | None = "qr_number_strip.png",
    approach: str = "red",
    orientation: str = "horizontal",
    length_cm: float = 28.0,
    height_cm: float = 2.0,
    dpi: int = 300,
    ruler: bool = False,
    as_base64: bool = False,
    base_url: str = CASE_STUDY_BASE_URL,
):
    """Compose the strip where every QR encodes the full case study URL."""
    if not number_str.isdigit():
        raise ValueError("Input must contain only digits (0-9).")

    payload = build_case_study_url(number_str, base_url)
    qr_version = select_qr_version(payload)

    tile_px = round((height_cm / 2.54) * dpi)
    total_slots = max(len(number_str), round(length_cm / height_cm))

    if orientation == "vertical":
        strip_w = tile_px
        strip_h = total_slots * tile_px
    else:
        strip_w = total_slots * tile_px
        strip_h = tile_px

    strip_img = Image.new("RGB", (strip_w, strip_h), (255, 255, 255))

    num_digits = len(number_str)
    pad_total = max(0, total_slots - num_digits)
    pad_left = pad_total // 2
    pad_right = pad_total - pad_left
    actual_slots = pad_left + num_digits + pad_right

    normal_qr_tile = create_digit_qr_tile(payload, None, tile_px, qr_version, approach=approach)
    digit_tiles = {
        ch: create_digit_qr_tile(payload, ch, tile_px, qr_version, approach=approach)
        for ch in sorted(set(number_str))
    }

    sequence = ([None] * pad_left) + list(number_str) + ([None] * pad_right)

    for idx, item in enumerate(sequence):
        tile = normal_qr_tile if item is None else digit_tiles[item]
        if orientation == "vertical":
            strip_img.paste(tile, (0, idx * tile_px))
        else:
            strip_img.paste(tile, (idx * tile_px, 0))

    if output_path:
        strip_img.save(output_path, dpi=(dpi, dpi))

    if as_base64:
        buf = io.BytesIO()
        strip_img.save(buf, format="PNG", dpi=(dpi, dpi))
        b64 = base64.b64encode(buf.getvalue()).decode("utf-8")
        return f"data:image/png;base64,{b64}"

    return {
        "width": strip_w,
        "height": strip_h,
        "orientation": orientation,
        "slots": actual_slots,
        "pad_left": pad_left,
        "pad_right": pad_right,
        "digits": number_str,
        "payload": payload,
        "qr_version": qr_version,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Generate a QR strip encoding a case study URL with embedded digits."
    )
    parser.add_argument("number", type=str, help="Case study number to append to the URL and display (e.g. 0123456789)")
    parser.add_argument(
        "--base-url",
        type=str,
        default=CASE_STUDY_BASE_URL,
        help=f"Override the default base URL (default: {CASE_STUDY_BASE_URL})",
    )
    parser.add_argument("-o", "--output", default="qr_number_strip.png", help="Output PNG path")
    parser.add_argument(
        "--approach",
        choices=["red", "white", "approach1", "approach2"],
        default="red",
        help="Approach: red (Approach 2) or white (Approach 1)",
    )
    parser.add_argument(
        "--orientation",
        choices=["horizontal", "vertical"],
        default="horizontal",
        help="Orientation: horizontal (28x2cm) or vertical (2x28cm)",
    )
    parser.add_argument("--length-cm", type=float, default=28.0, help="Strip length in cm (default: 28.0)")
    parser.add_argument("--height-cm", type=float, default=2.0, help="Strip height in cm (default: 2.0)")
    parser.add_argument("--dpi", type=int, default=300, help="Print resolution in DPI (default: 300)")
    parser.add_argument("--no-ruler", action="store_true", help="Disable the top centimeter ruler")
    parser.add_argument("--base64", action="store_true", help="Output base64 data URL to stdout")
    parser.add_argument("--json", action="store_true", help="Output JSON object with base64 data URL to stdout")

    args = parser.parse_args()
    appr = "white" if args.approach in ["white", "approach1"] else "red"
    full_url = build_case_study_url(args.number, args.base_url)

    if args.json or args.base64:
        b64_str = generate_strip(
            number_str=args.number,
            output_path=None,
            approach=appr,
            orientation=args.orientation,
            length_cm=args.length_cm,
            height_cm=args.height_cm,
            dpi=args.dpi,
            as_base64=True,
            base_url=args.base_url,
        )
        if args.json:
            print(
                json.dumps(
                    {
                        "success": True,
                        "number": args.number,
                        "payload": full_url,
                        "qr_version": select_qr_version(full_url),
                        "approach": appr,
                        "orientation": args.orientation,
                        "length_cm": args.length_cm,
                        "height_cm": args.height_cm,
                        "dpi": args.dpi,
                        "dataUrl": b64_str,
                    }
                )
            )
        else:
            print(b64_str)
    else:
        meta = generate_strip(
            number_str=args.number,
            output_path=args.output,
            approach=appr,
            orientation=args.orientation,
            length_cm=args.length_cm,
            height_cm=args.height_cm,
            dpi=args.dpi,
            as_base64=False,
            base_url=args.base_url,
        )
        print(
            f"Generated Version-{meta['qr_version']} QR strip saved to: {args.output}\n"
            f"Encoded URL: {meta['payload']}"
        )
