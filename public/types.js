// The type line as parts: supertypes, card types, subtypes. Pure and DOM-free;
// the type line text stays the one stored value, and these only read and write it.

import { TYPE_DATA } from "/public/type-data.js";

/** Offered as one-tap choices. Others can still be typed into the type line. */
export const SUPERTYPES = ["Basic", "Legendary", "Snow", "World", "Ongoing"];
export const SUPPLEMENTAL_TYPES = ["Conspiracy", "Dungeon", "Phenomenon", "Plane", "Scheme", "Vanguard"];
export const CARD_TYPES = ["Artifact", "Battle", "Creature", "Enchantment", "Instant", "Kindred", "Land", "Planeswalker", "Sorcery"];

// A type that is not a card type is a supertype when it is one of these.
const KNOWN_SUPERTYPES = new Set([...SUPERTYPES, "Elite", "Token", "Host"].map((word) => word.toLowerCase()));

/** Which subtypes make sense after which card type. */
const SUBTYPES = {
  Creature: TYPE_DATA.creature,
  Kindred: TYPE_DATA.creature,
  Artifact: TYPE_DATA.artifact,
  Enchantment: TYPE_DATA.enchantment,
  Land: TYPE_DATA.land,
  Planeswalker: TYPE_DATA.planeswalker,
  Instant: TYPE_DATA.spell,
  Sorcery: TYPE_DATA.spell,
  Battle: ["Siege"],
};

const ALL_SUBTYPES = [...new Set(Object.values(SUBTYPES).flat())].toSorted((a, b) => a.localeCompare(b));
// Looked up by lower case, so `time lord` finds `Time Lord`.
const CANONICAL = new Map(ALL_SUBTYPES.map((name) => [name.toLowerCase(), name]));
export const SEPARATOR_PATTERN = /[—–]|(?:^|\s)-(?:\s|$)/;

/**
 * Reads a type line. Everything before the dash is a supertype or a card type;
 * everything after is subtypes, read greedily so `Time Lord` stays one.
 * Nothing is dropped: a word nobody recognises is kept as a type or subtype.
 */
export function parseTypeLine(line) {
  const text = String(line ?? "");
  const separator = SEPARATOR_PATTERN.exec(text);
  const left = separator ? text.slice(0, separator.index) : text;
  const right = separator ? text.slice(separator.index + separator[0].length) : "";
  const supertypes = [];
  const types = [];
  for (const word of left.split(/\s+/).filter(Boolean)) {
    (KNOWN_SUPERTYPES.has(word.toLowerCase()) ? supertypes : types).push(canonicalWord(word));
  }
  const words = right.split(/\s+/).filter(Boolean);
  const subtypes = [];
  for (let i = 0; i < words.length; i += 1) {
    const pair = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : "";
    if (pair && CANONICAL.has(pair.toLowerCase())) {
      subtypes.push(CANONICAL.get(pair.toLowerCase()));
      i += 1;
    } else {
      subtypes.push(CANONICAL.get(words[i].toLowerCase()) ?? words[i]);
    }
  }
  return { supertypes, types, subtypes };
}

function canonicalWord(word) {
  const known = [...SUPERTYPES, ...CARD_TYPES, ...SUPPLEMENTAL_TYPES].find((name) => name.toLowerCase() === word.toLowerCase());
  return known ?? word;
}

/**
 * Up to `limit` subtypes to offer for what has been typed. With card types
 * chosen, only those types' subtypes; with none, all of them. Names that start
 * with the query come before names that merely contain it. Already-chosen
 * subtypes are left out.
 */
export function suggestSubtypes(types, query, chosen, limit = 8) {
  const pool = types.length
    ? [...new Set(types.flatMap((type) => SUBTYPES[type] ?? []))].toSorted((a, b) => a.localeCompare(b))
    : ALL_SUBTYPES;
  const needle = query.trim().toLowerCase();
  const taken = new Set(chosen.map((name) => name.toLowerCase()));
  const open = pool.filter((name) => !taken.has(name.toLowerCase()));
  if (!needle) return open.slice(0, limit);
  const starts = open.filter((name) => name.toLowerCase().startsWith(needle));
  const contains = open.filter((name) => !name.toLowerCase().startsWith(needle) && name.toLowerCase().includes(needle));
  return [...starts, ...contains].slice(0, limit);
}

const KINDS = ["supertype", "type", "subtype"];
const CARD_TYPE_NAMES = [...CARD_TYPES, ...SUPPLEMENTAL_TYPES];

/**
 * What to offer for what has been typed, across all three parts of the line: `{ name, kind }`,
 * supertypes before card types before subtypes, names starting with the query before names
 * containing it, nothing the line already has. Subtypes are those of the chosen card types, or
 * of every type when none is chosen. With nothing typed, a line with no card type yet is offered
 * the supertypes and card types, and one with a card type its subtypes.
 */
export function suggestTypes(parts, query, limit = 10) {
  const needle = query.trim().toLowerCase();
  const taken = new Set([...parts.supertypes, ...parts.types, ...parts.subtypes].map((name) => name.toLowerCase()));
  const all = [
    ...SUPERTYPES.map((name) => ({ name, kind: "supertype" })),
    ...CARD_TYPE_NAMES.map((name) => ({ name, kind: "type" })),
    ...suggestSubtypes(parts.types, "", parts.subtypes, Infinity).map((name) => ({ name, kind: "subtype" })),
  ].filter(({ name }) => !taken.has(name.toLowerCase()));
  if (!needle) {
    const kinds = parts.types.length ? ["subtype"] : ["supertype", "type"];
    return all.filter(({ kind }) => kinds.includes(kind)).slice(0, Math.max(limit, 14));
  }
  const rank = (entry) => [entry.name.toLowerCase().startsWith(needle) ? 0 : 1, KINDS.indexOf(entry.kind)];
  return all
    .filter(({ name }) => name.toLowerCase().includes(needle))
    .toSorted((a, b) => { const [pa, ka] = rank(a); const [pb, kb] = rank(b); return pa - pb || ka - kb; })
    .slice(0, limit);
}

/**
 * The word being typed at the end of `text` up to `caret`, for completing it in place: where it
 * starts, what it says, and whether it is after the dash. A subtype can be two words, so a
 * trailing `Time L` is read as one fragment when it is the start of a known subtype.
 */
export function typeFragment(text, caret = text.length) {
  const before = text.slice(0, caret);
  const dash = SEPARATOR_PATTERN.exec(before);
  const from = dash ? dash.index + dash[0].length : 0;
  const region = before.slice(from);
  const pair = /(\S+\s+\S*)$/.exec(region)?.[1];
  const hasPair = dash && pair && ALL_SUBTYPES.some((name) => name.toLowerCase().startsWith(pair.toLowerCase()));
  const query = hasPair ? pair : /(\S*)$/.exec(region)[1];
  return { start: caret - query.length, query, afterDash: Boolean(dash) };
}

const SEPARATOR = " — ";

/** The line from its parts. A draft with only subtypes keeps its dash, so adding a card type later keeps them. */
export function buildTypeLine({ supertypes, types, subtypes }) {
  const left = [...supertypes, ...types].join(" ");
  const right = subtypes.join(" ");
  if (!right) return left;
  return `${left}${SEPARATOR}${right}`.trimStart();
}

/** `elf` -> `Elf`, `time lord` -> `Time Lord`: what a typed subtype is stored as. */
export function titleCase(text) {
  const known = CANONICAL.get(text.trim().toLowerCase());
  if (known) return known;
  return text.trim().split(/\s+/).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

/** Which part of the line a word is, if it is one we know: `supertype`, `type`, `subtype`, or null. */
export function kindOf(name) {
  const word = String(name).trim().toLowerCase();
  if (KNOWN_SUPERTYPES.has(word)) return "supertype";
  if (CARD_TYPE_NAMES.some((type) => type.toLowerCase() === word)) return "type";
  return CANONICAL.has(word) ? "subtype" : null;
}

/** Adds `name` to the part it belongs to (`kind`), unless the line has it already. */
export function withWord(parts, name, kind) {
  const key = `${kind}s`;
  const word = kind === "subtype" ? titleCase(name) : canonicalWord(name.trim());
  if (!word || parts[key].some((have) => have.toLowerCase() === word.toLowerCase())) return parts;
  return { ...parts, [key]: [...parts[key], word] };
}

/** The features a type line asks for: a creature or vehicle has power and toughness, a planeswalker loyalty, a battle defense. */
export function featuresFor(typeLine) {
  const { types, subtypes } = parseTypeLine(typeLine);
  return [
    ...(types.includes("Creature") || subtypes.includes("Vehicle") ? ["power_toughness"] : []),
    ...(types.includes("Planeswalker") ? ["loyalty"] : []),
    ...(types.includes("Battle") ? ["defense"] : []),
  ];
}

/** Whether the type line says Land, which has no mana cost. */
export const isLand = (typeLine) => parseTypeLine(typeLine).types.includes("Land");

/**
 * Gentle notes on a face that is valid but probably unfinished: a creature with no creature
 * type, a spell with no cost, a spell that does nothing. They never block anything.
 */
export function advice(face) {
  const typeLine = String(face.type_line ?? "").trim();
  if (!typeLine) return [];
  const { types, subtypes } = parseTypeLine(typeLine);
  const notes = [];
  if (types.includes("Creature") && !subtypes.length) notes.push("A creature usually has a creature type after the dash, like Creature — Elf.");
  if ((face.features ?? []).includes("cost") && !isLand(typeLine) && !String(face.mana_cost ?? "").trim()) {
    notes.push("No mana cost, so this can't be cast the usual way.");
  }
  if (!String(face.rules_text ?? "").trim() && !String(face.flavor_text ?? "").trim() && !types.includes("Creature") && !types.includes("Land")) {
    notes.push("No rules text: nothing happens when this is played.");
  }
  return notes;
}
