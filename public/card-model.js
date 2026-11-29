import { allTemplates, isLook } from "/public/templates.js";
import { featuresFor, isLand } from "/public/types.js";

// The server says how long each field may be, so no page keeps its own copy.
export const limits = JSON.parse(document.getElementById("limits").textContent);
// So does the list of looks, frame colours and features a card may name.
export const choices = JSON.parse(document.getElementById("choices").textContent);

export const SAVE_DELAY_MS = 500;
export const RARITIES = ["common", "uncommon", "rare", "mythic"];
/** The fields a card with these features on has, base first. */
export const fieldsFor = (features) => [...choices.base, ...choices.features.filter((f) => features.includes(f.id)).flatMap((f) => f.fields)];

/** Keep shared fields and normalize every face before sending the document. */
export function cleanCard(card) {
  return {
    features: card.features,
    template: card.template ?? "",
    frame: card.frame ?? "",
    rarity: card.rarity ?? "common",
    art: card.art ?? null,
    art_position: card.art_position ?? null,
    art_zoom: card.art_zoom ?? null,
    art_is_card: card.art_is_card ?? false,
    keep_printed_text: card.keep_printed_text ?? false,
    back: card.back ? cleanCard(card.back) : null,
    half: card.half ? cleanCard(card.half) : null,
    ...Object.fromEntries(fieldsFor(card.features).map((f) => [f.key, card[f.key] ?? ""])),
  };
}

export const blankFace = (rarity) => cleanCard({ rarity, features: choices.features.filter((f) => f.default).map((f) => f.id) });
export const faceOf = (card, path) => path.reduce((face, key) => face?.[key], card);
export const replaceFace = (card, [key, ...rest], face) => key ? { ...card, [key]: replaceFace(card[key], rest, face) } : face;
export const sameSide = (a, b) => a.join("/") === b.join("/");

export const INSET_TYPES = {
  adventure: { label: "Adventure spell", types: ["Instant — Adventure", "Sorcery — Adventure"] },
  omen: { label: "Omen spell", types: ["Instant — Omen", "Sorcery — Omen"] },
  prepared: { label: "Prepared spell", types: ["Instant", "Sorcery"] },
};

export function fitTemplate(card, template) {
  const next = {
    ...card,
    template: template.id,
    features: choices.features.map(({ id }) => id).filter((id) =>
      template.requires.includes(id) || (card.features.includes(id) && !template.excludes.includes(id))),
  };
  for (const key of ["back", "half"]) {
    if (template.requires.includes(key)) next[key] ??= blankFace(card.rarity);
    if (template.excludes.includes(key)) next[key] = null;
  }
  const inset = INSET_TYPES[template.id];
  if (inset && next.half) {
    const half = next.half;
    const prior = Object.values(INSET_TYPES).find(({ types }) => types.includes(half.type_line));
    const typeLine = prior ? inset.types[prior.types.indexOf(half.type_line)] : half.type_line || inset.types[0];
    next.half = { ...half, template: "", type_line: typeLine, features: [...new Set([...half.features, "cost"])] };
  }
  return next;
}

export const needsHalf = (template) => template?.requires.includes("half") ?? false;
export const namedTemplate = (face) => allTemplates().find((template) => template.id === face.template);

const STATS = ["power_toughness", "loyalty", "defense"];
// A planeswalker's loyalty and a battle's defense are only drawn by their own layouts.
const STAT_LAYOUT = { loyalty: "planeswalker", defense: "battle" };

/**
 * The face with a new type line, and with the features that type calls for: a card has power and
 * toughness while its line says Creature (or Vehicle), loyalty while it says Planeswalker, defense
 * while it says Battle, and no mana cost while it says Land; nothing else picks a card's fields.
 * Taking a type away takes its stat off, and putting it back brings back what was typed in it
 * (`stash` holds what was taken off, so changing a line a word at a time loses nothing). A feature
 * the template needs or cannot draw is left as the template has it, and a type that gains loyalty or
 * defense moves a card wearing a plain look to the layout that draws it (and back when it goes).
 */
export function withTypeLine(face, typeLine, stash = {}) {
  const fieldsOf = (id) => choices.features.find((feature) => feature.id === id)?.fields ?? [];
  const [was, now] = [featuresFor(face.type_line ?? ""), featuresFor(typeLine)];
  const next = { ...face, type_line: typeLine };
  let features = [...face.features];
  let template = namedTemplate(face);
  const drop = (id) => {
    features = features.filter((have) => have !== id);
    for (const { key } of fieldsOf(id)) if (String(next[key] ?? "").trim()) stash[key] = next[key];
  };
  const add = (id) => {
    if (features.includes(id)) return;
    features.push(id);
    for (const { key } of fieldsOf(id)) if (stash[key] && !next[key]) next[key] = stash[key];
  };
  // A layout that was only there for a type that has gone goes back to the plain look.
  for (const id of STATS) {
    if (STAT_LAYOUT[id] && was.includes(id) && !now.includes(id) && template?.id === STAT_LAYOUT[id]) {
      next.template = "";
      template = undefined;
    }
  }
  for (const id of STATS) {
    if (now.includes(id) && !template?.excludes.includes(id)) add(id);
    else if (!now.includes(id) && was.includes(id) && !template?.requires.includes(id)) drop(id);
  }
  const [landed, left] = [isLand(typeLine) && !isLand(face.type_line ?? ""), !isLand(typeLine) && isLand(face.type_line ?? "")];
  if (landed && !template?.requires.includes("cost")) drop("cost");
  else if (left && !template?.excludes.includes("cost")) add("cost");
  next.features = choices.features.map(({ id }) => id).filter((id) => features.includes(id));
  const moved = now.find((id) => !was.includes(id) && STAT_LAYOUT[id]);
  const plain = !template || isLook(template) || Object.values(STAT_LAYOUT).includes(template.id);
  if (moved && plain) return fitTemplate(next, allTemplates().find(({ id }) => id === STAT_LAYOUT[moved]));
  return next;
}
