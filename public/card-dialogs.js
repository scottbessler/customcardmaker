import { html, useLayoutEffect, useRef, useState } from "/public/vendor/htm-preact.js";
import { CardFace } from "/public/card-face.js";
import { allTemplates } from "/public/templates.js";
import { INSET_TYPES, blankFace, cleanCard, fitTemplate, namedTemplate, needsHalf, sameSide } from "/public/card-model.js";

const CARD_STRUCTURES = [
  ["standard", "Standard", "One full card face"],
  ["split", "Split", "Left and right on one face"],
  ["double", "Double-faced", "A front and a back"],
];
const FACE_STRUCTURES = CARD_STRUCTURES.slice(0, 2);

/** The templates a face of this structure may wear: a split face needs one with a second half, a single one does not. */
const templatesFor = (mode) => allTemplates().filter((t) => needsHalf(t) === (mode === "split") && !t.requires.includes("back"));

/** The template to show chosen: the one asked for if this structure allows it; none asked for is the set's default look. */
const templateFor = (mode, id, fallback) => templatesFor(mode).find((t) => t.id === id)?.id ?? (mode === "split" ? "split" : fallback);

/** The face as this structure and template make it. A face wearing the set's own look keeps no template of its own, so it follows the set. */
function shaped(face, mode, id, fallback) {
  const made = withFaceStructure(face, mode);
  const chosen = templateFor(mode, id, fallback);
  const template = templatesFor(mode).find((t) => t.id === chosen);
  if (!template) return made;
  const fitted = fitTemplate(made, template);
  return template.id === fallback ? { ...fitted, template: "" } : fitted;
}

export function withFaceStructure(face, mode) {
  const template = namedTemplate(face);
  if (mode === "split") {
    if (face.half && needsHalf(template)) return face;
    return fitTemplate(face, allTemplates().find(({ id }) => id === "split"));
  }
  return { ...face, half: null, template: needsHalf(template) ? "" : face.template };
}

function StructureOptions({ name, label, options, value, onChange }) {
  return html`<fieldset class="tints structure-options">
    <legend>${label}</legend>
    ${options.map(([id, title, description]) => html`<label class="tint-option">
      <input type="radio" name=${name} value=${id} checked=${value === id} onChange=${() => onChange(id)} />
      <span>${title}</span>
      ${name === "structure" ? html`<small aria-hidden="true">${description}</small>` : null}
    </label>`)}
  </fieldset>`;
}

/** The templates a face of this structure may wear, each drawn with the card as it would look in it. */
function TemplateOptions({ name, mode, face, value, fallback, onChange, template, symbol, symbolSvg }) {
  const chosen = templateFor(mode, value, fallback);
  return html`<fieldset class="looks template-options">
    <legend>Template</legend>
    ${templatesFor(mode).map((t) => {
      const sample = fitTemplate(withFaceStructure(face, mode), t);
      return html`<label class=${`look-option${chosen === t.id ? " chosen" : ""}`}>
        <input type="radio" name=${name} value=${t.id} checked=${chosen === t.id} onChange=${() => onChange(t.id)} />
        <span class="look-thumb" aria-hidden="true"><${CardFace} card=${{ ...cleanCard(sample), art_is_card: false }} template=${template} symbol=${symbol} symbolSvg=${symbolSvg} /></span>
        <span class="look-name">${t.label}</span>
      </label>`;
    })}
  </fieldset>`;
}

/** What a card is made of: its structure (one face, split, double-faced) and the template each face wears. */
export function CardSetup({ initial, creating, template, symbol, symbolSvg, onApply, onCancel }) {
  const [structure, setStructure] = useState(initial.back ? "double" : initial.half ? "split" : "standard");
  const [front, setFront] = useState(initial.half ? "split" : "standard");
  const [back, setBack] = useState(initial.back?.half ? "split" : "standard");
  const [frontTemplate, setFrontTemplate] = useState(initial.template ?? "");
  const [backTemplate, setBackTemplate] = useState(initial.back?.template ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef(null);
  useLayoutEffect(() => { ref.current.showModal(); }, []);
  const close = () => { ref.current.close(); onCancel(); };
  const double = structure === "double";
  const frontMode = double ? front : structure;
  const removed = [
    initial.half && frontMode === "standard" ? "the front’s second half" : "",
    initial.back && !double ? "the back face" : "",
    double && initial.back?.half && back === "standard" ? "the back’s second half" : "",
  ].filter(Boolean);
  async function apply(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    const card = {
      ...shaped(initial, frontMode, frontTemplate, template),
      back: double ? shaped(initial.back ?? blankFace(initial.rarity), back, backTemplate, template) : null,
    };
    try {
      await onApply(cleanCard(card));
      close();
    } catch (failure) {
      setError(failure.message);
      setSaving(false);
    }
  }

  const look = { template, symbol, symbolSvg, fallback: template };
  const backFace = initial.back ?? blankFace(initial.rarity);
  return html`<dialog ref=${ref} class="confirm-dialog structure-dialog" aria-labelledby="structure-title"
    onCancel=${(event) => { event.preventDefault(); if (!saving) close(); }}>
    <form onSubmit=${apply}>
      <h2 id="structure-title">Card setup</h2>
      <${StructureOptions} name="structure" label="Card structure" options=${CARD_STRUCTURES} value=${structure} onChange=${setStructure} />
      ${double ? html`<div class="face-structures">
        <div class="face-setup">
          <${StructureOptions} name="front-structure" label="Front" options=${FACE_STRUCTURES} value=${front} onChange=${setFront} />
          <${TemplateOptions} name="front-template" mode=${front} face=${initial} value=${frontTemplate} onChange=${setFrontTemplate} ...${look} />
        </div>
        <div class="face-setup">
          <${StructureOptions} name="back-structure" label="Back" options=${FACE_STRUCTURES} value=${back} onChange=${setBack} />
          <${TemplateOptions} name="back-template" mode=${back} face=${backFace} value=${backTemplate} onChange=${setBackTemplate} ...${look} />
        </div>
      </div>` : html`<${TemplateOptions} name="template" mode=${structure} face=${initial} value=${frontTemplate} onChange=${setFrontTemplate} ...${look} />`}
      ${removed.length ? html`<p class="muted" role="status">Applying this change removes ${removed.join(" and ")} and its contents.</p>` : null}
      ${error ? html`<p class="error" role="alert">${error}</p>` : null}
      <footer>
        <button type="button" class="quiet" disabled=${saving} onClick=${close}>Cancel</button>
        <button type="submit" disabled=${saving}>${creating ? "Start editing" : "Apply"}</button>
      </footer>
    </form>
  </dialog>`;
}

export function cardSides(card) {
  return [
    { path: [], label: card.half && !card.back && !INSET_TYPES[card.template] ? "Left" : "Front" },
    ...(card.half ? [{ path: ["half"], label: INSET_TYPES[card.template]?.label ?? (card.back ? "Front right" : "Right") }] : []),
    ...(card.back ? [{ path: ["back"], label: "Back" }] : []),
    ...(card.back?.half ? [{ path: ["back", "half"], label: `Back ${INSET_TYPES[card.back.template]?.label ?? "right"}` }] : []),
  ];
}

export function SideTabs({ card, side, onSide }) {
  const sides = cardSides(card);
  if (sides.length === 1) return null;
  return html`<div class="faces" role="group" aria-label="Faces">
    ${sides.map(({ path, label }) => html`<button type="button" class=${`face-tab${sameSide(side, path) ? " chosen" : ""}`}
      aria-pressed=${String(sameSide(side, path))} onClick=${() => onSide(path)}>${label}</button>`)}
  </div>`;
}
