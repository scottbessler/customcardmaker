# Set symbol icons (`public/set-icons/`)

The icons a set symbol can be chosen from (everything in `public/set-icons/` except
`index.json`) are from [game-icons.net](https://game-icons.net), by Lorc, Delapouite and the
other game-icons.net contributors, and are licensed under
[Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/) (CC BY 3.0).

They are taken unchanged (the SVG path data) from the
[`@iconify-json/game-icons`](https://www.npmjs.com/package/@iconify-json/game-icons) package,
version 1.2.4, by `scripts/set_icons.py`, which also picks which ones and names them. The app
draws each as a mask in the card's rarity colour.

CC BY asks for credit: the set symbol picker shows it under the icons, and this file is the
notice in the repository. Keep both if the library changes. To change which icons there are,
edit `ICONS` in `scripts/set_icons.py` and run it as its docstring says.
