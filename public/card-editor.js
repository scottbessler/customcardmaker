import { html, render, useCallback, useEffect, useRef, useState } from "/public/vendor/htm-preact.js";
import { ArtExtension, RulesCleanup } from "/public/ai-tools.js";
import { api, uploadArt } from "/public/api.js";
import { artBackground, artUrl, prepareArt } from "/public/art.js";
import { ArtSearchDialog, Credit } from "/public/art-search.js";
import { CardFace } from "/public/card-face.js";
import { CardSetup, FaceOptions, SideTabs } from "/public/card-dialogs.js";
import { RARITIES, SAVE_DELAY_MS, choices, faceOf, fieldsFor, limits, replaceFace, sameSide } from "/public/card-model.js";
import { useFieldHelp } from "/public/field-help.js";
import { frameOf } from "/public/frame.js";
import { allTemplates, isLook, resolveTemplate } from "/public/templates.js";
import { TypeField } from "/public/type-field.js";
import { Confirm, Field, fieldProps } from "/public/ui.js";

const app = document.getElementById("app");
const setId = app.dataset.setId;
const cardId = app.dataset.cardId;
const aiEnabled = app.dataset.aiEnabled === "true";

const keep = (event) => event.preventDefault();

function Editor({ card, template, credit, onChange, onSetDefault, onCredit, artOpen, onCloseArt, artPart, orientation }) {
  const fields = fieldsFor(card.features);
  const has = (key) => fields.some((f) => f.key === key);
  const help = { mana_cost: useFieldHelp("mana_cost"), rules_text: useFieldHelp("rules_text") };
  const missing = fields.filter((f) => f.required && !String(card[f.key] ?? "").trim()).map((f) => f.label.toLowerCase());
  // Only a look can be a set's default (the server checks the same rule), so the
  // button that makes this card's template the set's is off for a layout.
  const chosen = card.template ? allTemplates().find((t) => t.id === card.template) : null;
  const mayDefault = Boolean(chosen && isLook(chosen) && card.template !== template);
  const artDialog = useRef(null);
  useEffect(() => {
    if (artOpen) artDialog.current.showModal();
    else artDialog.current.close();
  }, [artOpen]);
  const closeArt = () => {
    artDialog.current.close();
    onCloseArt();
  };
  const [searching, setSearching] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [artError, setArtError] = useState("");
  // An upload outlives the render that started it; apply it to the card as it
  // is when it lands, not as it was, so typing in the meantime is not lost.
  const latest = useRef(card);
  latest.current = card;
  const inputs = useRef({});
  const text = (key) => {
    const { bind = {} } = help[key] ?? {};
    return {
      name: key,
      ...fieldProps(card, key, onChange),
      ref: (el) => { inputs.current[key] = el; },
      // The help (symbols, in a cost or the rules) reads the key first and may tidy the value.
      onInput: (event) => {
        bind.onInput?.(event);
        onChange({ ...latest.current, [key]: event.currentTarget.value });
      },
      onKeyDown: bind.onKeyDown,
      onBlur: bind.onBlur,
      onClick: bind.onClick,
      onKeyUp: bind.onKeyUp,
    };
  };
  /** The button that opens the symbol list without typing a brace, for a field that takes symbols. */
  const symbolsButton = (key, what) => html`<button type="button" class="symbols-button" aria-label=${`Insert a symbol into the ${what}`}
    onMouseDown=${keep} onClick=${() => help[key].openAt(inputs.current[key])}>{ }</button>`;

  /** Art found on Openverse: keep it, and fill the artist from its credit if that is empty. */
  function pickedArt({ id, credit: found }) {
    setSearching(false);
    onCredit(id, found);
    const artist = latest.current.artist || found.creator.slice(0, limits.artist);
    onChange({ ...latest.current, art: id, art_position: null, art_zoom: null, artist });
  }

  async function chooseArt(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    setUploading(true);
    setArtError("");
    try {
      const { id } = await uploadArt(await prepareArt(file));
      onChange({ ...latest.current, art: id, art_position: null, art_zoom: null });
    } catch (e) {
      setArtError(e.message);
    } finally {
      setUploading(false);
    }
  }

  const crop = !card.art_is_card && artPart;
  const zoom = card.art_zoom ?? 100;
  const [artX, artY] = card.art_position ?? [50, 50];

  return html`<form class="panel card-form" onSubmit=${(e) => e.preventDefault()}>
    <fieldset class="form-section">
      <legend>Identity</legend>
      <p class=${`muted missing${missing.length ? "" : " done"}`} role="status">${missing.length ? `To finish this card: ${missing.join(", ")}.` : "Every required field is filled in."}</p>
      <${Field} label="Name"><input autocomplete="off" ...${text("name")} /><//>
      ${has("mana_cost") ? html`<${Field} label="Mana cost" action=${symbolsButton("mana_cost", "mana cost")}><input placeholder="2UU or {2}{U}{U}" autocomplete="off" ...${text("mana_cost")} /><//>${help.mana_cost.popup}` : null}
      <${TypeField} typeLine=${card.type_line} onChange=${(type_line) => onChange({ ...latest.current, type_line })} />
      <fieldset class="rarity">
        <legend>Rarity</legend>
        ${RARITIES.map((rarity) => html`<label class=${`rarity-option rarity-${rarity}`}>
          <input type="radio" name="rarity" value=${rarity} checked=${card.rarity === rarity} onChange=${() => onChange({ ...card, rarity })} />
          <i class="rarity-pip"></i>${rarity}
        </label>`)}
      </fieldset>
    </fieldset>

    <fieldset class="form-section frame-section">
      <legend>Frame</legend>
      <fieldset class="tints">
        <legend>Colour</legend>
        ${[["", "Auto"], ...choices.frames].map(([id, label]) => html`<label class=${`tint-option tint-${id || "auto"}`}>
          <input type="radio" name="frame" value=${id} checked=${card.frame === id} onChange=${() => onChange({ ...card, frame: id })} />
          <i class=${`tint-chip mtg-card frame-${id || frameOf({ ...card, frame: "" })}`}></i>${label}${id === "" ? html` <small>(${choices.frames.find(([f]) => f === frameOf({ ...card, frame: "" }))?.[1]})</small>` : null}
        </label>`)}
      </fieldset>
      <button type="button" class="quiet set-default-template" disabled=${!mayDefault} onClick=${() => onSetDefault(card.template)}>Use this look for every card in the set</button>
    </fieldset>

    <fieldset class="form-section">
      <legend>Text</legend>
      ${card.features.includes("loyalty")
        ? html`<p class="muted layout-hint">One ability per line: +1: Draw a card. A line with no cost, or starting with a colon, is a static ability.</p>`
        : card.template === "saga"
        ? html`<p class="muted layout-hint">Reminder text first, then one line per chapter: I: Draw a card. II, III: Gain 2 life.</p>`
        : null}

      <${Field} label="Rules text" count=${`${card.rules_text.length}/${limits.rules_text}`} action=${symbolsButton("rules_text", "rules text")}>
        <textarea rows="5" placeholder="Flying\n{T}: Draw a card." ...${text("rules_text")}></textarea>
      <//>
      ${help.rules_text.popup}
      ${aiEnabled ? html`<${RulesCleanup} text=${card.rules_text}
        onApply=${(rules_text) => onChange({ ...card, rules_text })} />` : null}
      ${has("flavor_text")
        ? html`<${Field} label="Flavor text" count=${`${card.flavor_text.length}/${limits.flavor_text}`}>
            <textarea rows="2" ...${text("flavor_text")}></textarea>
          <//>`
        : null}
    </fieldset>

    <fieldset class="form-section">
      <legend>Details</legend>
      <div class="row">
        ${has("loyalty") ? html`<${Field} label="Loyalty"><input placeholder="4" autocomplete="off" ...${text("loyalty")} /><//>` : null}
        ${has("power_toughness") ? html`<${Field} label="Power / toughness"><input placeholder="2/3" autocomplete="off" ...${text("power_toughness")} /><//>` : null}
        ${has("defense") ? html`<${Field} label="Defense"><input placeholder="5" autocomplete="off" ...${text("defense")} /><//>` : null}
        ${has("artist") ? html`<${Field} label="Artist"><input autocomplete="off" ...${text("artist")} /><//>` : null}
      </div>
    </fieldset>
  </form>
    <dialog ref=${artDialog} class="confirm-dialog art-dialog" data-orientation=${orientation} aria-labelledby="art-title"
      onCancel=${(e) => { e.preventDefault(); if (!uploading) closeArt(); }}>
      <div>
        <h2 id="art-title">Card art</h2>
        <div class="art-row">
          <div class=${`art-thumb${card.art && crop && zoom > 100 ? " art-zoomed" : ""}`}
            style=${card.art && (crop
              ? `${artBackground(card)};aspect-ratio:${crop.w}/${crop.h}`
              : `background-image:url(${artUrl(card.art)});background-size:contain;background-repeat:no-repeat${card.art_is_card ? ";aspect-ratio:var(--card-aspect)" : ""}`)}></div>
          <div class="art-actions">
            <label class="file-button" aria-busy=${String(uploading)}>
              ${uploading ? "Uploading…" : card.art ? "Replace image" : "Upload image"}
              <input type="file" name="art" accept="image/png,image/jpeg,image/webp" disabled=${uploading} onChange=${chooseArt} />
            </label>
            <button type="button" class="quiet search-art" disabled=${uploading} onClick=${() => setSearching(true)}>Find free art…</button>
            <button type="button" class="quiet remove-art" disabled=${!card.art || uploading} onClick=${() => onChange({ ...card, art: null, art_position: null, art_zoom: null, art_is_card: false, keep_printed_text: false })}>Remove</button>
            <p class="art-hint muted">PNG, JPEG or WebP. It is shrunk to fit before it is sent.</p>
          </div>
        </div>
        ${aiEnabled && artOpen && card.art && crop ? html`<${ArtExtension}
          key=${card.art} art=${card.art} orientation=${orientation} disabled=${uploading || searching}
          onApply=${({ id, credit: originalCredit }) => {
            if (originalCredit) onCredit(id, originalCredit);
            onChange({ ...card, art: id, art_position: null, art_zoom: null });
          }} />` : null}
        ${card.art && crop ? html`<fieldset class="form-section art-crop">
          <legend>Crop</legend>
          <${Field} label="Zoom" count=${`${zoom}%`}>
            <input type="range" min="100" max=${choices.art_zoom_max} value=${zoom} disabled=${uploading}
              aria-label="Zoom" aria-valuetext=${`${zoom}%`}
              onInput=${(e) => onChange({ ...card, art_zoom: e.currentTarget.valueAsNumber })} />
          <//>
          <${Field} label="Horizontal">
            <input type="range" min="0" max="100" value=${artX} disabled=${uploading}
              onInput=${(e) => onChange({ ...card, art_position: [e.currentTarget.valueAsNumber, artY] })} />
          <//>
          <${Field} label="Vertical">
            <input type="range" min="0" max="100" value=${artY} disabled=${uploading}
              onInput=${(e) => onChange({ ...card, art_position: [artX, e.currentTarget.valueAsNumber] })} />
          <//>
          <button type="button" class="quiet" disabled=${uploading || (artX === 50 && artY === 50 && zoom === 100)}
            onClick=${() => onChange({ ...card, art_position: null, art_zoom: null })}>Reset crop</button>
        </fieldset>` : null}
        ${card.art
          ? html`<label class="art-is-card">
              <input type="checkbox" name="art_is_card" checked=${card.art_is_card} onChange=${(e) => onChange({ ...card, art_is_card: e.currentTarget.checked })} />
              <span>This picture is a whole card, not just art. It fits inside the card, with the text laid over it.</span>
            </label>
            ${card.art_is_card
              ? html`<label class="art-is-card keep-printed">
                  <input type="checkbox" name="keep_printed_text" checked=${card.keep_printed_text} onChange=${(e) => onChange({ ...card, keep_printed_text: e.currentTarget.checked })} />
                  <span>Keep the words printed on the picture. Draw none of ours over it.</span>
                </label>`
              : null}`
          : null}
        ${card.art && credit ? html`<p class="art-credit-line"><${Credit} credit=${credit} /></p>` : null}
        <${ArtSearchDialog} open=${searching} onPick=${pickedArt} onCancel=${() => setSearching(false)} />
        <p class="error art-error" role="alert">${artError}</p>
        <footer><button type="button" disabled=${uploading} onClick=${closeArt}>Done</button></footer>
      </div>
    </dialog>
  `;
}

/** Where the editor's own links go; the card being edited is saved first. */
const cardUrl = (id) => `/sets/${setId}/cards/${id}`;

function EditorPage() {
  const [detail, setDetail] = useState(null);
  // Which face of the card the form is editing: [] its front, ["back"], or one of their halves.
  const [side, setSide] = useState([]);
  const [setup, setSetup] = useState(null);
  const [faceOptions, setFaceOptions] = useState(null);
  const [artOpen, setArtOpen] = useState(false);
  const [textEdit, setTextEdit] = useState(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(null);
  // Who made each piece of borrowed art, by art id.
  const [credits, setCredits] = useState({});
  // Edits are held here until the pause after the last keystroke, so a fast
  // typist makes one request, not one per letter.
  const pending = useRef(new Map());
  const timer = useRef(0);

  useEffect(() => {
    api("GET", `/api/sets/${setId}`).then((d) => {
      setDetail(d);
      setCredits(d.credits ?? {});
    }, (e) => setError(e.message));
  }, []);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const edits = [...pending.current];
    pending.current.clear();
    if (edits.length === 0) return;
    setStatus("Saving…");
    try {
      await Promise.all(edits.map(([id, card]) => api("PUT", `/api/cards/${id}`, card)));
      setStatus("Saved");
      setError("");
    } catch (e) {
      setStatus("");
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    const leaving = () => {
      for (const [id, card] of pending.current) {
        fetch(`/api/cards/${id}`, { method: "PUT", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(card) });
      }
    };
    addEventListener("pagehide", leaving);
    return () => removeEventListener("pagehide", leaving);
  }, []);

  function edit(id, card) {
    setDetail((d) => ({ ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, card } : c)) }));
    pending.current.set(id, card);
    setStatus("Unsaved changes");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  }

  /** Leaves for another page once what was typed has been saved. */
  async function go(href) {
    await flush();
    location.href = href;
  }
  const link = (href) => ({ href, onClick: (event) => { event.preventDefault(); go(href); } });

  async function duplicate(card) {
    await flush();
    try {
      const stored = await api("POST", `/api/sets/${setId}/cards`, card);
      location.href = cardUrl(stored.id);
    } catch (e) {
      setError(e.message);
    }
  }

  async function deleteCard(id) {
    setConfirming(null);
    pending.current.clear();
    clearTimeout(timer.current);
    try {
      await api("DELETE", `/api/cards/${id}`);
      location.href = `/sets/${setId}`;
    } catch (e) {
      setError(e.message);
    }
  }

  async function patchSet(patch) {
    try {
      const set = await api("PATCH", `/api/sets/${setId}`, patch);
      setDetail((d) => ({ ...d, set }));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }

  if (!detail) return html`<p class="error" role="alert">${error}</p>`;
  const { set, cards } = detail;
  const index = cards.findIndex((c) => c.id === cardId);
  const current = cards[index];
  if (!current) return html`<p class="error" role="alert">There is no such card.</p>`;
  const [before, after] = [cards[index - 1], cards[index + 1]];
  const editing = faceOf(current.card, side) ?? current.card;
  // A double-faced card is drawn front and back side by side; `root` is the face the form is on,
  // and so the one whose template says where art and text go.
  const root = side[0] === "back" && current.card.back ? ["back"] : [];
  const rootFace = faceOf(current.card, root);
  const layout = resolveTemplate(
    rootFace.template ? rootFace : { ...rootFace, template: current.card.template }, set.default_template,
  ).layout;
  const artPart = layout.body.filter((part) => part.tag === "art")
    .find((part) => sameSide(side, part.face === "half" ? [...root, "half"] : root));
  const scan = rootFace.art && rootFace.art_is_card;
  const hasArtControl = scan
    ? sameSide(side, root) && Boolean(artPart || rootFace.keep_printed_text)
    : Boolean(artPart);
  function openArt(path) {
    setSide(path);
    setArtOpen(true);
  }

  /**
   * What the card face needs to let one of its parts be edited where it is printed: the fields
   * it shows, their values, and how to change them. Which part is open is `textEdit`, an id made
   * of the face and the fields, so opening another part closes this one. `base` is the face
   * being drawn, front or back.
   */
  const editPartOf = (base) => (source, keys, half) => {
    const fields = fieldsFor(source.features).filter(({ key }) => keys.includes(key));
    if (!fields.length) return null;
    const path = half ? [...base, "half"] : base;
    const id = `${path.join(".")}:${fields.map(({ key }) => key).join(",")}`;
    return {
      keys: fields.map(({ key }) => key),
      title: `Edit ${fields.map(({ label }) => label.toLowerCase()).join(" and ")}`,
      active: textEdit === id,
      open: () => { setSide(path); setTextEdit(id); },
      close: () => setTextEdit((now) => (now === id ? null : now)),
      value: (key) => source[key] ?? "",
      max: (key) => limits[key],
      label: (key) => fields.find((f) => f.key === key)?.label ?? key,
      change: (key, value) => edit(current.id, replaceFace(current.card, path, { ...source, [key]: value })),
    };
  };
  const faces = current.card.back ? [[], ["back"]] : [[]];

  return html`
    <nav class="crumbs" aria-label="Where you are">
      <a class="back-to-set" ...${link(`/sets/${setId}`)}>← ${set.name}</a>
      <span class="muted">${set.code} · card ${current.position} of ${cards.length}</span>
      <span class="crumb-step">
        ${before ? html`<a class="quiet prev-card" rel="prev" ...${link(cardUrl(before.id))}>Previous</a>` : null}
        ${after ? html`<a class="quiet next-card" rel="next" ...${link(cardUrl(after.id))}>Next</a>` : null}
      </span>
      <p class="save-state" role="status">${status}</p>
    </nav>
    <p class="error" role="alert">${error}</p>

    <section class=${`creator${faces.length > 1 ? " creator-double" : ""}`}>
      <div class="stage">
        <div class="preview">
          ${faces.map((base) => html`<div class=${`preview-face${sameSide(root, base) ? " is-current" : ""}`} key=${base.join("")}
            data-face=${base.length ? "back" : current.card.back ? "front" : undefined}>
            <${CardFace} card=${current.card} flipped=${base.length > 0} template=${set.default_template}
              code=${set.code} symbol=${set.symbol} symbolSvg=${set.symbol_svg} number=${current.position} total=${cards.length}
              onArt=${(half) => openArt(half ? [...base, "half"] : base)} editPart=${editPartOf(base)} />
          </div>`)}
        </div>
        <div class="stage-actions">
          <button type="button" class="quiet duplicate-card" onClick=${() => duplicate(current.card)}>Duplicate</button>
          <button type="button" class="quiet danger-quiet delete-card" onClick=${() => setConfirming("card")}>Delete</button>
        </div>
      </div>
      <div class="editing">
        <div class="faces">
          <${SideTabs} card=${current.card} side=${side} onSide=${setSide} />
          <button type="button" class="quiet edit-structure" onClick=${() => setSetup({ initial: current.card, id: current.id })}>Card setup</button>
          <button type="button" class="quiet edit-template" onClick=${() => setFaceOptions({ initial: current.card, initialSide: side, id: current.id })}>Template and fields</button>
          ${hasArtControl ? null : html`<button type="button" class="quiet" onClick=${() => openArt(side)}>Edit art</button>`}
        </div>
        <${Editor}
          key=${`${current.id}-${side}`}
          card=${editing}
          template=${set.default_template}
          credit=${credits[editing?.art]}
          onChange=${(card) => edit(current.id, replaceFace(current.card, side, card))}
          artOpen=${artOpen}
          orientation=${layout.orientation}
          artPart=${scan ? undefined : artPart}
          onCloseArt=${() => setArtOpen(false)}
          onSetDefault=${(default_template) => patchSet({ default_template })}
          onCredit=${(id, credit) => setCredits((now) => ({ ...now, [id]: credit }))}
        />
      </div>
    </section>

    ${faceOptions ? html`<${FaceOptions} ...${faceOptions} template=${set.default_template} symbol=${set.symbol} symbolSvg=${set.symbol_svg}
      onCancel=${() => setFaceOptions(null)} onApply=${(card) => edit(faceOptions.id, card)} />` : null}
    ${setup ? html`<${CardSetup} initial=${setup.initial} creating=${false}
      onCancel=${() => setSetup(null)} onApply=${async (card) => {
        if (!faceOf(card, side)) setSide([]);
        edit(setup.id, card);
      }} />` : null}
    <${Confirm}
      open=${confirming === "card"}
      title="Delete this card?"
      body=${`"${current.card.name || "Untitled card"}" will be removed and the cards after it renumbered.`}
      action="Delete card"
      onConfirm=${() => deleteCard(current.id)}
      onCancel=${() => setConfirming(null)}
    />
  `;
}

render(html`<${EditorPage} />`, app);
