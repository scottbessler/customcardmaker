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
const SEPARATOR = " — ";
const SEPARATOR_PATTERN = /[—–]|(?:^|\s)-(?:\s|$)/;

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

/** Keep the separator while a draft has subtypes, even with an empty left side. */
export function buildTypeLine({ supertypes, types, subtypes }) {
  const left = [...supertypes, ...types].join(" ");
  const right = subtypes.join(" ");
  if (!right) return left;
  return `${left}${SEPARATOR}${right}`.trimStart();
}

/** Adds or removes `name` from a list, case-insensitively. */
export function toggled(list, name) {
  const has = list.some((item) => item.toLowerCase() === name.toLowerCase());
  return has ? list.filter((item) => item.toLowerCase() !== name.toLowerCase()) : [...list, name];
}

/** `elf` -> `Elf`, `time lord` -> `Time Lord`: what a typed subtype is stored as. */
export function titleCase(text) {
  const known = CANONICAL.get(text.trim().toLowerCase());
  if (known) return known;
  return text
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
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

/** Which part of the line a word is, if it is one we know: `supertype`, `type`, `subtype`, or null. */
export function kindOf(name) {
  const word = String(name).trim().toLowerCase();
  if (KNOWN_SUPERTYPES.has(word)) return "supertype";
  if (CARD_TYPE_NAMES.some((type) => type.toLowerCase() === word)) return "type";
  return CANONICAL.has(word) ? "subtype" : null;
}

/** The part a typed word goes in: what it is if we know it, else a subtype (a word we do not know is a subtype). */
export const kindFor = (name) => kindOf(name) ?? "subtype";

/** Adds `name` to the part it belongs to, unless the line has it already. */
export function withWord(parts, name, kind = kindFor(name)) {
  const key = `${kind}s`;
  const word = kind === "subtype" ? titleCase(name) : canonicalWord(name.trim());
  if (!word || parts[key].some((have) => have.toLowerCase() === word.toLowerCase())) return parts;
  return { ...parts, [key]: [...parts[key], word] };
}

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

/** Offers for the word at the caret of a type line typed as text. After the dash only subtypes. */
export function suggestInLine(text, caret = text.length, limit = 8) {
  const { start, query, afterDash } = typeFragment(text, caret);
  const parts = parseTypeLine(text.slice(0, start) + text.slice(caret));
  const options = suggestTypes(parts, query, afterDash ? 40 : limit);
  return { start, options: afterDash ? options.filter(({ kind }) => kind === "subtype").slice(0, limit) : options };
}

/** The line with the fragment at `start`..`caret` replaced by the chosen word, and where the caret goes. */
export function completeLine(text, start, caret, { name, kind }) {
  const hasDash = SEPARATOR_PATTERN.test(text.slice(0, start));
  const left = text.slice(0, start);
  const rest = text.slice(caret);
  if (kind === "subtype" && !hasDash) {
    const joined = `${left.trimEnd()}${SEPARATOR}${name}`;
    return { value: joined + rest, caret: joined.length };
  }
  const word = kind === "subtype" ? name : `${name} `;
  return { value: left + word + rest, caret: left.length + word.length };
}
