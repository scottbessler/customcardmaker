#!/usr/bin/env python3
"""Builds the set-symbol icon library in public/set-icons/ from game-icons.net.

The icons are game-icons.net's (CC BY 3.0; SET-ICONS-LICENSE.md). This takes them from the
`@iconify-json/game-icons` npm package, which holds all of them as SVG path data:

    npm pack @iconify-json/game-icons
    tar xzf iconify-json-game-icons-*.tgz
    python3 scripts/set_icons.py package/icons.json

Each chosen icon is written as `public/set-icons/<id>.svg`, one black path on a 512 square,
unchanged, and `public/set-icons/index.json` lists `[id, label]` in the order the picker shows
them. The server reads the index (to know which ids a set may choose) and the card draws the
SVG as a mask, so it takes the rarity colour. To change the library, edit ICONS and run it again.
"""
import json
import os
import sys

# (game-icons id, label), grouped as the picker shows them.
ICONS = [
    # Arms and heraldry
    ("crossed-swords", "Crossed swords"), ("broadsword", "Sword"), ("battle-axe", "Battle axe"),
    ("war-axe", "War axe"), ("trident", "Trident"), ("bow-arrow", "Bow"), ("hammer-drop", "Hammer"),
    ("mailed-fist", "Gauntlet"), ("visored-helm", "Helm"), ("knight-banner", "Banner"), ("crown", "Crown"),
    ("tiara", "Tiara"), ("castle", "Castle"), ("tower-flag", "Tower"), ("checkered-flag", "Flag"),
    # Creatures
    ("dragon-head", "Dragon"), ("dragon-spiral", "Coiled dragon"), ("wyvern", "Wyvern"), ("griffin-symbol", "Griffin"),
    ("unicorn", "Unicorn"), ("minotaur", "Minotaur"), ("wolf-head", "Wolf"), ("lion", "Lion"), ("bear-head", "Bear"),
    ("fox-head", "Fox"), ("stag-head", "Stag"), ("deer-head", "Deer"), ("rabbit-head", "Rabbit"), ("cat", "Cat"),
    ("squirrel", "Squirrel"), ("eagle-emblem", "Eagle"), ("raven", "Raven"), ("owl", "Owl"), ("bat-wing", "Bat wing"),
    ("snake", "Serpent"), ("scorpion", "Scorpion"), ("frog", "Frog"), ("turtle-shell", "Turtle"),
    ("octopus", "Octopus"), ("crab", "Crab"), ("butterfly", "Butterfly"), ("bee", "Bee"), ("ant", "Ant"),
    ("beetle-shell", "Beetle"), ("robot-golem", "Golem"),
    # Death and the uncanny
    ("death-skull", "Skull"), ("crowned-skull", "Crowned skull"), ("crossed-bones", "Bones"), ("ghost", "Ghost"),
    ("fangs", "Fangs"), ("claw-slashes", "Claws"), ("paw-print", "Paw print"), ("broken-heart", "Broken heart"),
    ("heart-wings", "Winged heart"),
    # Elements and sky
    ("fire", "Fire"), ("flame", "Flame"), ("candle-flame", "Candle"), ("burning-meteor", "Meteor"),
    ("lightning-storm", "Lightning"), ("tornado", "Tornado"), ("snowflake-1", "Snowflake"), ("water-drop", "Water"),
    ("drop", "Drop"), ("wave-crest", "Wave"), ("sun", "Sun"), ("moon", "Moon"), ("star-formation", "Stars"),
    ("sparkles", "Sparkles"), ("planet-conquest", "Planet"), ("mountains", "Mountains"), ("volcano", "Volcano"),
    # Growing things
    ("pine-tree", "Pine"), ("oak-leaf", "Oak leaf"), ("tree-branch", "Branch"), ("vine-leaf", "Vine"),
    ("acorn", "Acorn"), ("rose", "Rose"), ("lotus", "Lotus"), ("flower-emblem", "Flower"), ("mushroom", "Mushroom"),
    ("feather", "Feather"), ("angel-wings", "Wings"), ("wing-cloak", "Wing cloak"),
    # Treasures and tools
    ("crystal-growth", "Crystals"), ("emerald", "Gem"), ("ring", "Ring"), ("chest", "Chest"), ("key", "Key"),
    ("padlock", "Lock"), ("scroll-unfurled", "Scroll"), ("open-book", "Book"), ("spell-book", "Spellbook"),
    ("quill-ink", "Quill"), ("potion-ball", "Potion"), ("hourglass", "Hourglass"), ("anvil", "Anvil"),
    ("gears", "Gears"), ("cog", "Cog"), ("anchor", "Anchor"), ("compass", "Compass"), ("ship-wheel", "Ship's wheel"),
    ("sailboat", "Ship"), ("dice-six-faces-six", "Die"), ("chess-knight", "Knight"), ("chess-king", "King"),
    ("chess-queen", "Queen"), ("chess-rook", "Rook"),
    # Signs
    ("eye-of-horus", "Eye"), ("all-seeing-eye", "All-seeing eye"), ("pentacle", "Pentacle"), ("triquetra", "Triquetra"),
    ("ankh", "Ankh"), ("yin-yang", "Yin and yang"), ("infinity", "Infinity"), ("spiral-shell", "Spiral"),
    ("nautilus-shell", "Nautilus"), ("honeycomb", "Honeycomb"), ("fist", "Fist"), ("hand", "Hand"),
]


def main():
    source = json.load(open(sys.argv[1]))
    icons = source["icons"]
    out = os.path.join(os.path.dirname(__file__), "..", "public", "set-icons")
    os.makedirs(out, exist_ok=True)
    for name in os.listdir(out):
        os.remove(os.path.join(out, name))
    index = []
    for id_, label in ICONS:
        body = icons[id_]["body"]
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">{body}</svg>\n'
        open(os.path.join(out, f"{id_}.svg"), "w").write(svg)
        index.append([id_, label])
    json.dump(index, open(os.path.join(out, "index.json"), "w"), indent=0)
    print(f"{len(index)} icons")


if __name__ == "__main__":
    main()
