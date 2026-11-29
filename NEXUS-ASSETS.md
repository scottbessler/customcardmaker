# Frame pictures (`public/frames/nexus-v1/`)

The standard ("Basic") card look is drawn from bitmap parts of a printed Magic frame:
the metal border with its art window, the coloured pins round the name plate, type plate
and text box, the tinted texture that fills them, the legendary crown, and the
power/toughness plate.

## Where they come from

They are copies of the frame parts that [MTG Nexus](https://www.mtgnexus.com) serves for its
own card renderer, from `https://www.mtgnexus.com/img/render/`:

| Here | There |
| --- | --- |
| `border-<frame>.webp` | `borders/<frame>.jpg` |
| `pins-<frame or pair>.webp` | `pins/<frame>.png`, `pins/gold-<a>-<b>.png` |
| `text-<frame or pair>.webp` | `textbox/textures/<frame>.jpg`, `textbox/textures/gold-<a>-<b>.jpg` |
| `crown-<frame or pair>.webp` | `extras/legendary/<frame>.png`, `extras/legendary/gold-<a>-<b>.png` |
| `twins-<frame>.webp` | `twins/<frame>.png` (the name and type plates, with their bevel) |
| `pt-<frame>.webp` | `pt/<frame>.png` |
| `border-nyx-<frame>.webp` | `borders/nyx/<frame>.jpg` (an enchantment's border) |
| `border-devoid-<frame>.webp`, `twins-devoid-<frame>.webp` | `borders/devoid/`, `twins/devoid/` |
| `border-dfc-<frame>.webp`, `twins-dfc-<frame>.webp`, `pt-dfc-<frame>.webp` | `borders/dfc/`, `twins/dfc/`, `pt/dfc/` (a double-faced card's) |
| `border-vehicle.webp`, `pt-vehicle.webp` | `borders/vehicle.jpg`, `pt/vehicle.png` |

`<frame>` is `white blue black red green gold colorless artifact land`; a pair is one of the ten
two-colour combinations, named the way Nexus names them (`white-blue`, `red-white`, ...).
They were fetched on 2026-11-29 at the owner's direction, by `scripts/fetch_frames.py`, which also converts them
(`python3 scripts/fetch_frames.py` rebuilds anything missing; it needs Pillow).

## What was done to them

Converted to WebP, and the border, pins, plates and texture cropped to the frame area (the card's own
black margin removed), which also leaves out the watermark and logo Nexus prints in that margin.
The crown keeps only the top 250 of its 840 rows. Nothing else was changed.

## Rights

**These are not ours and carry no licence we hold.** The frame designs are Magic: The Gathering
artwork, which belongs to Wizards of the Coast; MTG Nexus serves them and, as far as we know,
tolerates their use, but that is not a licence, and we have no written permission from either.
They are here because the project's owner decided to use them, for non-commercial fan content
(see Wizards' Fan Content Policy). If either party asks for them to be removed, delete this
directory, drop the `--nx-*` rules at the end of `public/css/04-cards.css` and the `framePictures`
call in `public/card-face.js`; the drawn look the other layouts use takes over.

Nothing here should be sold, and the site's footer already says it is not endorsed by Wizards.

To replace them: draw the same eleven kinds of part to the same places (`public/templates/modern.xml`
gives them in card-width units, and the stylesheet block says how each is windowed), drop them in a
new `nexus-vN` directory, and change `PICTURES` in `public/card-face.js`.
