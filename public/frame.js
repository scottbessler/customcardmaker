// Pure card logic: what frame a card wears, and how its text breaks into
// symbols. Nothing here touches the DOM, so the editor and the printed view
// can never disagree about what a cost means.

const WUBRG = ["W", "U", "B", "R", "G"];

// What a bare character in a mana cost means: one symbol each. Anything that needs more than
// one character (`{10}`, `{W/U}`) keeps its braces, which is the only thing they are for.
const BARE_COST = /[0-9wubrgcxyzse]/i;

/**
 * A mana cost with its braces filled in: `2UU` -> `{2}{U}{U}`. Spaces are dropped, text already
 * in braces is kept as typed, and a `{` still waiting for its `}` is left alone so `{W/U}` can be
 * typed one key at a time. `caret` is a position in `text`; the one returned is the same place
 * in the new value.
 */
export function bracedCost(text, caret = String(text ?? "").length) {
  const source = String(text ?? "");
  let value = "";
  let at = caret;
  for (let i = 0; i < source.length; ) {
    if (i === caret) at = value.length;
    const closed = /^\{[^{}]*\}/.exec(source.slice(i));
    // A closed group is copied whole; an unclosed `{` and what follows it, up to the next `{`, is
    // too; a bare character is wrapped.
    const piece = closed?.[0] ?? (source[i] === "{" ? /^\{[^{]*/.exec(source.slice(i))[0] : null);
    if (piece) {
      for (let k = 0; k < piece.length; k += 1) {
        if (i + k === caret) at = value.length + k;
      }
      value += piece;
      i += piece.length;
    } else {
      if (BARE_COST.test(source[i])) value += `{${source[i].toUpperCase()}}`;
      else if (!/\s/.test(source[i])) value += source[i];
      i += 1;
    }
  }
  if (caret >= source.length) at = value.length;
  return { value, caret: at };
}

/** `{2}{U}{U}` -> ["2", "U", "U"]. Anything outside braces is ignored; a bare `2UU` reads the same. */
export function costSymbols(cost) {
  return [...bracedCost(cost).value.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1].toUpperCase());
}

/** The colours a cost pays in, in WUBRG order. Hybrid and Phyrexian count for both sides. */
export function colorsOf(cost) {
  const seen = new Set();
  for (const symbol of costSymbols(cost)) {
    for (const part of symbol.split("/")) if (WUBRG.includes(part)) seen.add(part);
  }
  return WUBRG.filter((c) => seen.has(c));
}

/** The frame treatment: the one named on the card, else from its cost: a colour, `gold` for several, or `land`/`artifact`/`colorless`. */
export function frameOf(card) {
  // A frame the author chose wins; otherwise it follows from the cost and type.
  if (card.frame) return card.frame;
  const type = String(card.type_line ?? "").toLowerCase();
  const colors = colorsOf(card.mana_cost);
  if (colors.length > 1) return "gold";
  if (colors.length === 1) return colors[0].toLowerCase();
  if (type.includes("land")) return "land";
  if (type.includes("artifact")) return "artifact";
  return "colorless";
}

/**
 * The bitmap frame parts a card is drawn from (`public/frames/`, NEXUS-ASSETS.md), by file stem. `base` is the
 * metal the frame is of; a card of exactly two colours has the pins, texture and crown of that pair. Some kinds
 * of card have a frame of their own: a vehicle, an enchantment (the Nyx one), a devoid card, a double-faced
 * one, in that order of precedence for the border, and their own plates and power/toughness.
 */
const PAIRS = { WU: "white-blue", WB: "white-black", UB: "blue-black", UR: "blue-red", BR: "black-red", BG: "black-green", WR: "red-white", RG: "red-green", WG: "green-white", UG: "green-blue" };
const FRAME_FILES = { w: "white", u: "blue", b: "black", r: "red", g: "green", gold: "gold", artifact: "artifact", land: "land", colorless: "colorless" };
export function frameFiles(card, frame, { doubleFaced = false } = {}) {
  const base = FRAME_FILES[frame] ?? "colorless";
  const colors = colorsOf(card.mana_cost);
  const pair = frame === "gold" && colors.length === 2 ? PAIRS[colors.join("")] ?? base : base;
  const line = String(card.type_line ?? "");
  const devoid = /\bdevoid\b/i.test(card.rules_text ?? "");
  const vehicle = /\bvehicle\b/i.test(line);
  const border = devoid ? `devoid-${base}` : vehicle ? "vehicle" : /\benchantment\b/i.test(line) ? `nyx-${base}` : doubleFaced ? `dfc-${base}` : base;
  // The rim colours (`--pin-*` tokens): the metal's, or from one to the other for a pair; a vehicle's is copper.
  const [left, right = left] = vehicle ? ["vehicle"] : pair.split("-");
  return { border, text: pair, crown: pair, vehicle, rim: [left, right] };
}

/** `{T}` and `{2}{G}` inside prose -> [{text}, {symbol}, ...]. */
export function tokenize(line) {
  const tokens = [];
  let last = 0;
  for (const match of String(line).matchAll(/\{([^{}]+)\}/g)) {
    if (match.index > last) tokens.push({ text: line.slice(last, match.index) });
    tokens.push({ symbol: match[1].toUpperCase() });
    last = match.index + match[0].length;
  }
  if (last < line.length) tokens.push({ text: line.slice(last) });
  return tokens;
}

/**
 * A line split into reminder text and the rest. Magic prints reminder text — the
 * words in parentheses — in italics. Parentheses do not nest in reminder text, so
 * the first `)` closes the run.
 */
export function reminders(line) {
  const text = String(line ?? "");
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(/\(([^()]*)\)/g)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), reminder: false });
    parts.push({ text: match[1], reminder: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), reminder: false });
  return parts;
}

/**
 * The symbols the Mana font draws, by its own names: `w`, `2`, `wu` (hybrid),
 * `2w`, `wp` (Phyrexian), `tap`. The `every symbol has a glyph` e2e test checks
 * each one against the font, so this list cannot drift from it.
 */
export const SYMBOL_KEYS = [
  ...Array.from({ length: 21 }, (_, n) => String(n)),
  "w", "u", "b", "r", "g", "c", "x", "y", "z", "s", "e", "p", "tap", "untap", "chaos",
  "wu", "wb", "ub", "ur", "br", "bg", "rw", "rg", "gw", "gu",
  "2w", "2u", "2b", "2r", "2g", "cw", "cu", "cb", "cr", "cg",
  "wp", "up", "bp", "rp", "gp",
  "wup", "wbp", "ubp", "urp", "brp", "bgp", "rwp", "rgp", "gwp", "gup",
];
/** The symbols a mana cost cannot hold. */
const NOT_IN_COST = new Set(["tap", "untap", "chaos"]);
// Offered first, left to right as they are printed on the cards.
const COMMON = ["w", "u", "b", "r", "g", "c", "x", "0", "1", "2", "3", "4", "5", "6", "tap"];

/** What goes between the braces for a font name: `wu` -> `W/U`, `tap` -> `T`. */
export function symbolLabel(key) {
  if (key === "tap") return "T";
  if (key === "untap") return "Q";
  if (key === "chaos") return "CHAOS";
  if (/^\d+$/.test(key) || key.length === 1) return key.toUpperCase();
  return (/^2[wubrg]$/.test(key) ? `2/${key[1]}` : [...key].join("/")).toUpperCase();
}

/**
 * The symbols to offer for what was typed after a `{`, as the labels to put between braces.
 * Nothing typed offers the common ones; `w/` offers every white hybrid; either order of a
 * hybrid matches. A cost never offers tap, untap or chaos.
 */
export function symbolsMatching(query, forCost = false) {
  const wanted = String(query).toLowerCase().replaceAll("/", "").trim();
  // Once a slash is typed it is a hybrid that is being asked for.
  const hybrid = String(query).includes("/");
  const pool = (wanted ? SYMBOL_KEYS : COMMON).filter((key) => !(forCost && NOT_IN_COST.has(key)) && !(hybrid && !symbolLabel(key).includes("/")));
  if (!wanted) return pool.map(symbolLabel);
  const swapped = wanted.length >= 2 ? wanted[1] + wanted[0] + wanted.slice(2) : wanted;
  // `tap` and `untap` can be spelled out, once there is more than a letter to go on.
  const names = (key) => [symbolLabel(key).replaceAll("/", "").toLowerCase(), ...(wanted.length > 1 && NOT_IN_COST.has(key) ? [key] : [])];
  const hits = pool.filter((key) => names(key).some((n) => n.startsWith(wanted) || (!/^\d/.test(wanted) && n.startsWith(swapped))));
  return hits.toSorted((a, b) => symbolLabel(a).length - symbolLabel(b).length).slice(0, 30).map(symbolLabel);
}

/**
 * Every symbol, in the groups the picker shows them in, as the labels that go between braces:
 * the basics and numbers, hybrids, Phyrexian, and the rest. A cost leaves out tap, untap and chaos.
 */
const isBasic = (label) => /^(\d+|[WUBRGCXYZ])$/.test(label);
const isPhyrexian = (label) => label.includes("/") && label.endsWith("/P");
const isHybrid = (label) => label.includes("/") && !isPhyrexian(label);

export function symbolGroups(forCost = false) {
  const labels = SYMBOL_KEYS.filter((key) => !(forCost && NOT_IN_COST.has(key))).map(symbolLabel);
  const [basic, hybrid, phyrexian] = [isBasic, isHybrid, isPhyrexian];
  return [
    // The colours first, as they are printed, then the numbers.
    { id: "basic", label: "Mana", symbols: labels.filter(basic).toSorted((a, b) => Number(/^\d/.test(a)) - Number(/^\d/.test(b))) },
    { id: "hybrid", label: "Hybrid", symbols: labels.filter(hybrid) },
    { id: "phyrexian", label: "Phyrexian", symbols: labels.filter(phyrexian) },
    { id: "other", label: "Other", symbols: labels.filter((label) => !basic(label) && !hybrid(label) && !phyrexian(label)) },
  ].filter((group) => group.symbols.length);
}

/**
 * A line split where `[b]`, `[i]` and `[u]` switch bold, italic and underline on and off:
 * `a [b]b[/b]` -> [{text: "a "}, {text: "b", b: true}]. A tag is never shown; one left open
 * runs to the end of the line.
 */
export function formatted(line) {
  const text = String(line ?? "");
  const segments = [];
  const on = { b: false, i: false, u: false };
  let last = 0;
  const push = (to) => { if (to > last) segments.push({ text: text.slice(last, to), ...on }); };
  for (const match of text.matchAll(/\[(\/?)([biu])\]/gi)) {
    push(match.index);
    on[match[2].toLowerCase()] = !match[1];
    last = match.index + match[0].length;
  }
  push(text.length);
  return segments;
}

const KNOWN = new Set(SYMBOL_KEYS);
const ALIASES = { t: "tap", q: "untap" };

/**
 * The font's name for what was typed between braces, or `null` if it has none.
 * `{T}` is tap, `{W/U}` and `{U/W}` are one hybrid symbol, `{G/U/P}` and
 * `{U/G/P}` one Phyrexian hybrid.
 */
export function symbolKey(symbol) {
  const raw = String(symbol).toLowerCase().replaceAll("/", "");
  const key = ALIASES[raw] ?? raw;
  if (KNOWN.has(key)) return key;
  // Either order of a pair names the same symbol; the font only has one.
  const swapped = key.length >= 2 ? key[1] + key[0] + key.slice(2) : key;
  return KNOWN.has(swapped) ? swapped : null;
}

/**
 * Rules text shrinks in steps rather than measuring, so the same card renders
 * the same size on every host. Returns a font size in container-width units.
 */
export function rulesSize(card) {
  const weight = String(card.rules_text ?? "").length + String(card.flavor_text ?? "").length * 0.8;
  if (weight <= 140) return 4.2;
  if (weight <= 220) return 3.8;
  if (weight <= 320) return 3.4;
  if (weight <= 450) return 3.0;
  return 2.6;
}

/**
 * A planeswalker's rules text, one ability per line: `+1: Draw a card`, `−X: ...`,
 * `0: ...`. A line with no loyalty cost (a static ability, or Nexus's bare `: ...`)
 * has an empty cost. A minus may be typed `-`, `–` or `−`; it is drawn as `−`.
 */
export function abilities(text) {
  return String(text ?? "")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const match = /^\s*([+\-–−]\s*(?:\d+|X)|0)\s*:\s*(.*)$/i.exec(line);
      if (match) return { cost: match[1].replace(/\s+/g, "").replace(/[-–]/, "−").toUpperCase(), text: match[2] };
      return { cost: "", text: line.replace(/^\s*:\s*/, "") };
    });
}

/**
 * A saga's rules text: reminder text first, then one line per chapter, `I: ...` or
 * `I, II: ...`. A line after a chapter that names none belongs to that chapter.
 * Chapters are numbered in Roman numerals only.
 */
export function chapters(text) {
  const reminder = [];
  const list = [];
  for (const line of String(text ?? "").split("\n")) {
    if (!line.trim()) continue;
    const match = /^\s*([IVX]+(?:\s*[,–-]\s*[IVX]+)*)\s*:\s*(.*)$/.exec(line);
    if (match) list.push({ marks: match[1].split(/\s*[,–-]\s*/), lines: [match[2]] });
    else if (list.length) list.at(-1).lines.push(line);
    else reminder.push(line.replace(/^\s*:\s*/, ""));
  }
  return { reminder, chapters: list };
}

/**
 * Whether a template can draw a card with these features on: it needs its `requires` and has
 * nowhere to put its `excludes`. (The server checks the same rule; this is for what the editor
 * offers.)
 */
export function worksWith(template, features) {
  return template.requires.every((id) => features.includes(id)) && !template.excludes.some((id) => features.includes(id));
}
