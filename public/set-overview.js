import { html, render, useEffect, useState } from "/public/vendor/htm-preact.js";
import { api } from "/public/api.js";
import { CardFace, setIconStyle } from "/public/card-face.js";
import { CardSetup } from "/public/card-dialogs.js";
import { blankFace } from "/public/card-model.js";
import { BulkBar, TransferDialog } from "/public/bulk.js";
import { allTemplates, isLook } from "/public/templates.js";
import { Confirm } from "/public/ui.js";

const app = document.getElementById("app");
const setId = app.dataset.setId;
const setSymbols = JSON.parse(document.getElementById("set-symbols").textContent);

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The set symbol, chosen from a grid: the plain shapes, then the icon library, each drawn as it is
 * on the card, with a filter by name. One click picks it (and saves it).
 */
function SymbolPicker({ value, custom, onPick }) {
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const shown = setSymbols.filter(([id, label]) => !wanted || label.toLowerCase().includes(wanted) || id.includes(wanted));
  const current = setSymbols.find(([id]) => id === value);
  return html`<fieldset class="symbol-picker">
    <legend>${custom ? "Fallback set symbol" : "Set symbol"}: <strong class="symbol-current">${current?.[1] ?? value}</strong></legend>
    <input type="search" class="symbol-filter" name="symbol-filter" placeholder="Filter symbols" aria-label="Filter symbols"
      value=${query} onInput=${(event) => setQuery(event.currentTarget.value)} />
    <div class="symbol-grid" role="radiogroup" aria-label="Set symbol">
      ${shown.map(([id, label, kind]) => html`<label class=${`symbol-choice${id === value ? " is-chosen" : ""}`} title=${label} key=${id}>
        <input type="radio" name="set-symbol" value=${id} checked=${id === value} aria-label=${label} onChange=${() => onPick(id)} />
        <i class=${`symbol-swatch swatch-${kind}`} data-symbol=${id} style=${kind === "icon" ? setIconStyle(id) : undefined} aria-hidden="true"></i>
      </label>`)}
      ${shown.length ? null : html`<p class="muted">No symbol is called that.</p>`}
    </div>
    <p class="muted symbol-credit">Icons by Lorc, Delapouite and others at <a href="https://game-icons.net" rel="noopener">game-icons.net</a>, CC BY 3.0.</p>
  </fieldset>`;
}

/** The set's own settings. Each one is saved as soon as it is changed. */
function Settings({ set, count, onPatch, onUpload, onDelete }) {
  return html`<section class="panel set-settings" aria-labelledby="settings-title">
    <h2 id="settings-title">Set settings</h2>
    <div class="row">
      <label>Name<input name="set-name" defaultValue=${set.name} maxLength="64" onChange=${(e) => onPatch({ name: e.currentTarget.value })} /></label>
      <label>Code<input name="set-code" defaultValue=${set.code} maxLength="5" onChange=${(e) => onPatch({ code: e.currentTarget.value })} /></label>
    </div>
    <div class="row">
      <label class="default-look">Default look
        <select name="default-template" value=${set.default_template} onChange=${(e) => onPatch({ default_template: e.currentTarget.value })}>
          ${allTemplates().filter(isLook).map(({ id, label }) => html`<option value=${id} selected=${id === set.default_template}>${label}</option>`)}
        </select>
      </label>
    </div>
    <${SymbolPicker} value=${set.symbol} custom=${Boolean(set.symbol_svg)} onPick=${(symbol) => onPatch({ symbol })} />
    <label class="default-look symbol-upload">${set.symbol_svg ? "Replace custom symbol (SVG)" : "Upload custom symbol (SVG)"}
      <input type="file" name="set-symbol-svg" accept=".svg,image/svg+xml" onChange=${onUpload} />
    </label>
    ${set.symbol_svg ? html`<button type="button" class="quiet" onClick=${() => onPatch({ symbol_svg: "" })}>Remove custom symbol</button>` : null}
    <label class="public-toggle">
      <input type="checkbox" name="public" checked=${set.public} onChange=${(e) => onPatch({ public: e.currentTarget.checked })} />
      <span>Show this set in the public gallery</span>
    </label>
    <p class="muted public-help">${set.public
      ? html`Anyone can see this set, its cards and their art, with your display name on it. <a class="public-link" href=${`/gallery/${set.id}`}>View it as they do</a>.`
      : "Anyone could then see this set, its cards and their art, with your display name on it. You can take it down again at any time."}</p>
    <div class="danger-zone">
      <button type="button" class="danger delete-set" onClick=${onDelete}>Delete set</button>
      <span class="muted">Removes the set and its ${plural(count, "card")}.</span>
    </div>
  </section>`;
}

function OverviewPage() {
  const [detail, setDetail] = useState(null);
  const [setup, setSetup] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(null);
  // Select mode: tapping a card picks it instead of opening it, and the bulk bar appears above the cards.
  const [bulk, setBulk] = useState(false);
  const [picked, setPicked] = useState(() => new Set());
  const [transfer, setTransfer] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    api("GET", `/api/sets/${setId}`).then(setDetail, (e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!bulk) return undefined;
    const leave = (event) => {
      // Escape closes a dialog first; only a bare one ends select mode.
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) endBulk();
    };
    addEventListener("keydown", leave);
    return () => removeEventListener("keydown", leave);
  }, [bulk]);

  function startBulk() {
    setNotice(null);
    setPicked(new Set());
    setBulk(true);
  }

  function endBulk() {
    setBulk(false);
    setPicked(new Set());
  }

  function togglePicked(id) {
    setPicked((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** Back from the server's idea of the set, after cards were moved or deleted. */
  async function reload() {
    setDetail(await api("GET", `/api/sets/${setId}`));
  }

  async function bulkDelete() {
    setConfirming(null);
    const ids = [...picked];
    try {
      await api("POST", "/api/cards/delete", { ids });
      await reload();
      endBulk();
      setNotice({ text: `Deleted ${plural(ids.length, "card")}.` });
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }

  async function bulkTransfer(to) {
    const ids = [...picked];
    const copy = transfer === "copy";
    const done = await api("POST", "/api/cards/transfer", { ids, to, copy });
    setTransfer(null);
    await reload();
    endBulk();
    setNotice({ text: `${copy ? "Copied" : "Moved"} ${plural(done.count, "card")} to`, link: { href: `/sets/${done.set.id}`, label: done.set.name } });
    setError("");
  }

  /** A new card is made, then opened to be filled in. */
  async function addCard(card) {
    const stored = await api("POST", `/api/sets/${setId}/cards`, card);
    location.href = `/sets/${setId}/cards/${stored.id}`;
  }

  async function deleteSet() {
    setConfirming(null);
    try {
      await api("DELETE", `/api/sets/${setId}`);
      location.href = "/";
    } catch (e) {
      setError(e.message);
    }
  }

  async function uploadSymbol(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    if (file.size > 16 * 1024 || !file.size) {
      input.value = "";
      setError("Choose an SVG up to 16 KiB.");
      return;
    }
    try {
      await patchSet({ symbol_svg: await file.text() });
    } catch (e) {
      setError(e.message);
    } finally {
      input.value = "";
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

  return html`
    <section class="set-bar">
      <div class="set-title">
        <h1>${set.name}</h1>
        <p class="muted set-meta"><span class="set-code">${set.code}</span> · ${plural(cards.length, "card")}${set.public ? html` · <span class="public-badge">Public</span>` : null}</p>
      </div>
    </section>
    <p class="error" role="alert">${error}</p>

    <section class="set-cards" aria-labelledby="cards-title">
      <div class="cards-head">
        <h2 id="cards-title">Cards</h2>
        <div class="set-tools">
          ${cards.length
            ? html`<button type="button" class="quiet select-cards" aria-pressed=${String(bulk)} onClick=${bulk ? endBulk : startBulk}>${bulk ? "Done" : "Select"}</button>`
            : null}
          ${bulk ? null : html`<button type="button" class="add-card" onClick=${() => setSetup(true)}><span class="plus">+</span>Add card</button>`}
        </div>
      </div>
      ${notice
        ? html`<p class="notice" role="status">${notice.text}${notice.link ? html` <a href=${notice.link.href}>${notice.link.label}</a>.` : null}</p>`
        : null}
      ${bulk
        ? html`<${BulkBar}
            count=${picked.size}
            total=${cards.length}
            onAll=${() => setPicked(new Set(cards.map((c) => c.id)))}
            onNone=${() => setPicked(new Set())}
            onMove=${() => setTransfer("move")}
            onCopy=${() => setTransfer("copy")}
            onDelete=${() => setConfirming("bulk")}
          />`
        : null}
      ${cards.length
        ? html`<ul class="card-grid" aria-label="Cards in this set">
            ${cards.map((c) => html`<li class=${`grid-item${bulk && picked.has(c.id) ? " picked" : ""}`} key=${c.id}>
              ${bulk
                ? html`<${CardFace} card=${c.card} template=${set.default_template} code=${set.code} symbol=${set.symbol} symbolSvg=${set.symbol_svg}
                    number=${c.position} total=${cards.length} selected=${picked.has(c.id)} onClick=${() => togglePicked(c.id)} />`
                : html`<a class="card-link" href=${`/sets/${setId}/cards/${c.id}`} aria-label=${`Edit ${c.card.name || "Untitled card"}`}>
                    <${CardFace} card=${c.card} template=${set.default_template} code=${set.code} symbol=${set.symbol} symbolSvg=${set.symbol_svg}
                      number=${c.position} total=${cards.length} />
                  </a>`}
            </li>`)}
          </ul>`
        : html`<p class="muted empty">No cards yet. Add the first one.</p>`}
    </section>

    <${Settings} set=${set} count=${cards.length} onPatch=${patchSet} onUpload=${uploadSymbol} onDelete=${() => setConfirming("set")} />

    ${setup ? html`<${CardSetup} initial=${blankFace()} creating=${true} template=${set.default_template} symbol=${set.symbol} symbolSvg=${set.symbol_svg} onCancel=${() => setSetup(false)} onApply=${addCard} />` : null}
    <${Confirm}
      open=${confirming === "bulk"}
      title=${`Delete ${plural(picked.size, "card")}?`}
      body="They will be removed and the cards after them renumbered. This cannot be undone."
      action=${`Delete ${plural(picked.size, "card")}`}
      onConfirm=${bulkDelete}
      onCancel=${() => setConfirming(null)}
    />
    <${TransferDialog}
      open=${transfer !== null}
      mode=${transfer ?? "move"}
      count=${picked.size}
      currentSetId=${setId}
      onSubmit=${bulkTransfer}
      onCancel=${() => setTransfer(null)}
    />
    <${Confirm}
      open=${confirming === "set"}
      title="Delete this set?"
      body=${`"${set.name}" and all ${cards.length} of its cards will be removed. This cannot be undone.`}
      action="Delete set"
      onConfirm=${deleteSet}
      onCancel=${() => setConfirming(null)}
    />
  `;
}

render(html`<${OverviewPage} />`, app);
