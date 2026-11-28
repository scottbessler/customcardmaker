import { html, useEffect, useLayoutEffect, useRef, useState } from "/public/vendor/htm-preact.js";
import { CardFace } from "/public/card-face.js";
import { allTemplates } from "/public/templates.js";
import { INSET_TYPES, blankFace, choices, cleanCard, faceOf, fitTemplate, limits, namedTemplate, needsHalf, replaceFace, sameSide } from "/public/card-model.js";
import { Field } from "/public/ui.js";

const CARD_STRUCTURES = [
  ["standard", "Standard", "One full card face"],
  ["split", "Split", "Left and right on one face"],
  ["double", "Double-faced", "A front and a back"],
];
const FACE_STRUCTURES = CARD_STRUCTURES.slice(0, 2);

/** The templates a face of this structure may wear: a split face needs one with a second half, a single one does not. */
const templatesFor = (mode) => allTemplates().filter((t) => needsHalf(t) === (mode === "split") && !t.requires.includes("back"));

/** The template to show chosen: the one asked for if this structure allows it, else the structure's own first. */
const templateFor = (mode, id) => templatesFor(mode).find((t) => t.id === id)?.id ?? (mode === "split" ? "split" : "");

/** The face as this structure and template make it. */
function shaped(face, mode, id) {
  const made = withFaceStructure(face, mode);
  const template = templatesFor(mode).find((t) => t.id === templateFor(mode, id));
  return template ? fitTemplate(made, template) : made;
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

function TemplateOptions({ name, mode, value, onChange }) {
  const options = [...(mode === "split" ? [] : [["", "Set default"]]), ...templatesFor(mode).map((t) => [t.id, t.label])];
  return html`<fieldset class="tints structure-options template-options">
    <legend>Template</legend>
    ${options.map(([id, title]) => html`<label class="tint-option">
      <input type="radio" name=${name} value=${id} checked=${templateFor(mode, value) === id} onChange=${() => onChange(id)} />
      <span>${title}</span>
    </label>`)}
  </fieldset>`;
}

export function CardSetup({ initial, creating, onApply, onCancel }) {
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
      ...shaped(initial, frontMode, frontTemplate),
      back: double ? shaped(initial.back ?? blankFace(initial.rarity), back, backTemplate) : null,
    };
    try {
      await onApply(cleanCard(card));
      close();
    } catch (failure) {
      setError(failure.message);
      setSaving(false);
    }
  }

  return html`<dialog ref=${ref} class="confirm-dialog structure-dialog" aria-labelledby="structure-title"
    onCancel=${(event) => { event.preventDefault(); if (!saving) close(); }}>
    <form onSubmit=${apply}>
      <h2 id="structure-title">Card setup</h2>
      <${StructureOptions} name="structure" label="Card structure" options=${CARD_STRUCTURES} value=${structure} onChange=${setStructure} />
      ${double ? html`<div class="face-structures">
        <div class="face-setup">
          <${StructureOptions} name="front-structure" label="Front" options=${FACE_STRUCTURES} value=${front} onChange=${setFront} />
          <${TemplateOptions} name="front-template" mode=${front} value=${frontTemplate} onChange=${setFrontTemplate} />
        </div>
        <div class="face-setup">
          <${StructureOptions} name="back-structure" label="Back" options=${FACE_STRUCTURES} value=${back} onChange=${setBack} />
          <${TemplateOptions} name="back-template" mode=${back} value=${backTemplate} onChange=${setBackTemplate} />
        </div>
      </div>` : html`<${TemplateOptions} name="template" mode=${structure} value=${frontTemplate} onChange=${setFrontTemplate} />`}
      ${removed.length ? html`<p class="muted" role="status">Applying this change removes ${removed.join(" and ")} and its contents.</p>` : null}
      ${error ? html`<p class="error" role="alert">${error}</p>` : null}
      <footer>
        <button type="button" class="quiet" disabled=${saving} onClick=${close}>Cancel</button>
        <button type="submit" disabled=${saving}>${creating ? "Start editing" : "Apply structure"}</button>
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

export function FaceOptions({ initial, initialSide, template, symbol, symbolSvg, onApply, onCancel }) {
  const [draft, setDraft] = useState(initial);
  const [side, setSide] = useState(initialSide);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const cancel = () => { ref.current.close(); onCancel(); };
  const card = faceOf(draft, side);
  const isHalf = side.at(-1) === "half";
  const parent = isHalf ? faceOf(draft, side.slice(0, -1)) : null;
  const inset = INSET_TYPES[parent?.template];
  const selected = allTemplates().find((t) => t.id === (card.template || template));
  const change = (next) => setDraft(replaceFace(draft, side, next));
  const lock = (id) => selected.requires.includes(id) ? "Required" : selected.excludes.includes(id) ? "Unavailable" : "";
  const toggle = (id, label, checked, update) => html`<label class="tint-option">
    <input type="checkbox" name=${`feature-${id}`} checked=${checked} disabled=${Boolean(lock(id))} onChange=${(e) => update(e.currentTarget.checked)} />
    ${label}${lock(id) ? html`<small>${lock(id)}</small>` : null}
  </label>`;
  return html`<dialog ref=${ref} class="confirm-dialog template-setup" aria-labelledby="template-title"
    onCancel=${(e) => { e.preventDefault(); if (!saving) cancel(); }}>
    <div>
      <h2 id="template-title">Template and fields</h2>
      <${SideTabs} card=${draft} side=${side} onSide=${setSide} />
      ${isHalf ? html`<${Field} label="Half type">
        ${inset ? html`<select value=${card.type_line} onChange=${(event) => change({ ...card, type_line: event.currentTarget.value })}>
          ${inset.types.map((line) => html`<option value=${line} selected=${line === card.type_line}>${line}</option>`)}
          ${!inset.types.includes(card.type_line)
            ? html`<option value=${card.type_line} selected>${card.type_line || "Choose a type"}</option>` : null}
        </select>` : html`<input value=${card.type_line} maxLength=${limits.type_line}
          onInput=${(event) => change({ ...card, type_line: event.currentTarget.value })} />`}
      <//>` : html`<fieldset class="looks">
        <legend>Template</legend>
        ${allTemplates().filter((t) => needsHalf(t) === Boolean(card.half) && !t.requires.includes("back")).map((t) => {
          const next = fitTemplate(card, t);
          return html`<label class=${`look-option${selected === t ? " chosen" : ""}`}>
            <input type="radio" name="template" value=${t.id} checked=${selected === t} onChange=${() => change(next)} />
            <span class="look-thumb"><${CardFace} card=${{ ...cleanCard(next), art_is_card: false }} template=${template} symbol=${symbol} symbolSvg=${symbolSvg} /></span>
            <span class="look-name">${t.label}</span>
          </label>`;
        })}
      </fieldset>
      `}
      ${!inset ? html`<fieldset class="tints features">
        <legend>Features</legend>
        ${choices.features.map(({ id, label }) => toggle(id, label, card.features.includes(id), (on) =>
          change({ ...card, features: on ? [...card.features, id] : card.features.filter((f) => f !== id) })))}
      </fieldset>` : null}
      ${error ? html`<p class="error" role="alert">${error}</p>` : null}
      <footer>
        <button type="button" class="quiet" disabled=${saving} onClick=${cancel}>Cancel</button>
        <button type="button" class="apply-template" disabled=${saving} onClick=${async () => {
          setSaving(true);
          setError("");
          try {
            await onApply(cleanCard(draft));
            cancel();
          } catch (e) {
            setError(e.message);
            setSaving(false);
          }
        }}>Apply changes</button>
      </footer>
    </div>
  </dialog>`;
}
