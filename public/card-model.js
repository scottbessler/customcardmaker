import { allTemplates } from "/public/templates.js";
import { featuresFor } from "/public/types.js";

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

/**
 * The face with a new type line, and with the features that type calls for turned on: typing
 * Creature (or Vehicle) gives it power and toughness, Planeswalker loyalty, Battle defense. Only a
 * type that was not on the line before turns one on, so a feature taken off by hand stays off while
 * the line is edited around it, and a feature the card's template cannot draw is never turned on.
 */
export function withTypeLine(face, typeLine) {
  const template = namedTemplate(face);
  const before = featuresFor(face.type_line ?? "");
  const wanted = featuresFor(typeLine).filter((id) => !before.includes(id) && !face.features.includes(id) && !template?.excludes.includes(id));
  if (!wanted.length) return { ...face, type_line: typeLine };
  const features = choices.features.map(({ id }) => id).filter((id) => face.features.includes(id) || wanted.includes(id));
  return { ...face, type_line: typeLine, features };
}
