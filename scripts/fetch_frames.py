#!/usr/bin/env python3
"""Fetches the frame pictures in public/frames/nexus-v1/ from MTG Nexus and converts them.

These are not ours: NEXUS-ASSETS.md says where they come from and the rights in them. Run
this to (re)build the directory; files that are already there are kept unless --force is given.

    python3 scripts/fetch_frames.py [--force]

Needs Pillow (`pip install pillow`). Every picture is converted to WebP; the card-sized ones are
cut to the frame area (the card's black margin, where Nexus puts its watermark and logo, is dropped),
and a legendary crown keeps only the top of the card.
"""
import io
import os
import sys
import urllib.request

from PIL import Image

BASE = "https://www.mtgnexus.com/img/render/"
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "frames", "nexus-v1")
FRAME = (23, 23, 577, 777)  # the frame area of a 600x840 card

COLORS = ["white", "blue", "black", "red", "green", "gold", "colorless", "artifact", "land"]
PAIRS = ["white-blue", "white-black", "blue-black", "blue-red", "black-red", "black-green", "red-white", "red-green", "green-white", "green-blue"]


def get(path):
    request = urllib.request.Request(BASE + path, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return Image.open(io.BytesIO(response.read()))


def plan():
    """(output name, source path, how to convert) for every picture."""
    jobs = []
    for c in COLORS:
        jobs += [
            (f"border-{c}", f"borders/{c}.jpg", "photo"),
            (f"pt-{c}", f"pt/{c}.png", "whole"),
            (f"twins-{c}", f"twins/{c}.png", "frame-lossless"),
            # An enchantment's border is the Nyx one; a devoid card's is the devoid one, with its own plates.
            (f"border-nyx-{c}", f"borders/nyx/{c}.jpg", "photo"),
            (f"border-devoid-{c}", f"borders/devoid/{c}.jpg", "photo"),
            (f"twins-devoid-{c}", f"twins/devoid/{c}.png", "frame-lossless"),
            # A double-faced card's.
            (f"border-dfc-{c}", f"borders/dfc/{c}.jpg", "photo"),
            (f"twins-dfc-{c}", f"twins/dfc/{c}.png", "frame-lossless"),
            (f"pt-dfc-{c}", f"pt/dfc/{c}.png", "whole"),
        ]
    for c in COLORS + PAIRS:
        stem = c if c in COLORS else f"gold-{c}"
        jobs += [
            (f"pins-{c}", f"pins/{stem}.png", "frame-lossless"),
            (f"text-{c}", f"textbox/textures/{stem}.jpg", "photo-frame"),
            (f"crown-{c}", f"extras/legendary/{stem}.png", "crown"),
        ]
    # A vehicle's border and power/toughness plate are the same whatever its colour.
    jobs += [("border-vehicle", "borders/vehicle.jpg", "photo"), ("pt-vehicle", "pt/vehicle.png", "whole")]
    return jobs


def convert(image, how):
    if how == "whole":
        return image.convert("RGBA"), {"lossless": True, "method": 6}
    if how == "crown":
        return image.convert("RGBA").crop((0, 0, 600, 250)), {"quality": 92, "method": 6}
    if how == "frame-lossless":
        return image.convert("RGBA").crop(FRAME), {"lossless": True, "method": 6}
    if how == "photo-frame":
        return image.convert("RGB").crop(FRAME), {"quality": 82, "method": 6}
    # A whole-card photograph (a border): the frame area, which has no alpha.
    return image.convert("RGB").crop(FRAME), {"quality": 86, "method": 6}


def main():
    force = "--force" in sys.argv
    os.makedirs(OUT, exist_ok=True)
    made = skipped = 0
    for name, path, how in plan():
        target = os.path.join(OUT, name + ".webp")
        if os.path.exists(target) and not force:
            skipped += 1
            continue
        image, options = convert(get(path), how)
        image.save(target, "WEBP", **options)
        made += 1
    print(f"{made} written, {skipped} kept")


if __name__ == "__main__":
    main()
