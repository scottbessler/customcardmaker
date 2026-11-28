import { html, useRef, useState } from "/public/vendor/htm-preact.js";
import { Popup } from "/public/field-help.js";
import { buildTypeLine, kindOf, parseTypeLine, suggestTypes, withWord } from "/public/types.js";

const SPLIT = /\s*[—–]\s*/;
const PARTS = ["supertypes", "types", "subtypes"];

/**
 * The type line as one box: a pill for each supertype, card type and subtype, and a field to
 * type the next in. What is typed is offered across all three; picking one files it under the
 * part it is (a supertype before the card types, a subtype after the dash), and a word nobody
 * knows is a subtype. It holds nothing about the line itself: it reads the text and hands back
 * new text, so it and the printed card are never two copies.
 */
export function TypeField({ typeLine, onChange, label = "Type line" }) {
  const parts = parseTypeLine(typeLine);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef(null);
  const input = useRef(null);
  const options = open ? suggestTypes(parts, query) : [];

  const commit = (next) => onChange(buildTypeLine(next));
  const reset = (focus = true) => { setQuery(""); setActive(-1); if (focus) input.current?.focus(); };

  function add({ name, kind }, focus = true) {
    commit(withWord(parts, name, kind));
    reset(focus);
  }

  /** Free text: a pasted `Legendary Creature — Elf` is read as a line, a word as the part it is. */
  function addTyped(text, focus = true) {
    const typed = text.trim();
    if (!typed) return;
    if (SPLIT.test(typed)) {
      const read = parseTypeLine(typed);
      commit(Object.fromEntries(PARTS.map((part) => [part, [...parts[part], ...read[part].filter((word) =>
        !parts[part].some((have) => have.toLowerCase() === word.toLowerCase()))]])));
      reset(focus);
    } else {
      add({ name: typed, kind: kindOf(typed) ?? "subtype" }, focus);
    }
  }

  function removeLast() {
    const part = PARTS.toReversed().find((name) => parts[name].length);
    if (part) commit({ ...parts, [part]: parts[part].slice(0, -1) });
  }

  function onInput(event) {
    const text = event.currentTarget.value;
    // A supertype or card type is a word you can finish with a space; a subtype can have two.
    const word = text.trimEnd();
    if (text.endsWith(" ") && ["supertype", "type"].includes(kindOf(word) ?? "")) {
      add({ name: word, kind: kindOf(word) });
      return;
    }
    setQuery(text);
    setOpen(true);
    setActive(-1);
  }

  function onKeyDown(event) {
    const typed = query.trim();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (options.length ? (index + step + options.length) % options.length : -1));
    } else if (event.key === "Enter" || event.key === ",") {
      // Never submits the form. A suggestion that was arrowed to wins; otherwise what was typed is the word.
      event.preventDefault();
      if (options[active]) add(options[active]);
      else addTyped(typed);
    } else if (event.key === "Tab" && typed && options.length) {
      // Completes to the best suggestion, the way a type-ahead does.
      event.preventDefault();
      add(options[Math.max(active, 0)]);
    } else if (event.key === "Escape") {
      if (open) event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Backspace" && !query) {
      removeLast();
    }
  }

  const pill = (kind, name, part) => html`<span class=${`type-pill pill-${kind}`} key=${`${kind}-${name}`}>${name}<button
    type="button" class="pill-remove" aria-label=${`Remove ${name}`}
    onClick=${() => { commit({ ...parts, [part]: parts[part].filter((word) => word !== name) }); input.current?.focus(); }}>×</button></span>`;

  return html`<div class="type-field">
    <span class="field-label" id="type-field-label">${label}</span>
    <div class="type-box" ref=${box} onClick=${(event) => { if (event.target === event.currentTarget) input.current?.focus(); }}>
      ${parts.supertypes.map((name) => pill("supertype", name, "supertypes"))}
      ${parts.types.map((name) => pill("type", name, "types"))}
      ${parts.subtypes.map((name) => pill("subtype", name, "subtypes"))}
      <input
        ref=${input}
        class="type-input"
        name="type-entry"
        role="combobox"
        aria-labelledby="type-field-label"
        aria-expanded=${String(options.length > 0)}
        aria-controls="type-field-options"
        aria-autocomplete="list"
        aria-activedescendant=${options[active] ? `type-field-option-${active}` : undefined}
        autocomplete="off"
        autocapitalize="off"
        placeholder=${typeLine ? "" : "Legendary Creature — Elf Wizard"}
        value=${query}
        onInput=${onInput}
        onFocus=${() => setOpen(true)}
        onBlur=${() => { setOpen(false); addTyped(query, false); setQuery(""); setActive(-1); }}
        onKeyDown=${onKeyDown}
      />
    </div>
    <${Popup} anchor=${box.current} open=${options.length > 0} class="type-popup" label="Type suggestions">
      <ul id="type-field-options" class="type-list" role="listbox" aria-label="Type suggestions">
        ${options.map(({ name, kind }, index) => html`<li id=${`type-field-option-${index}`} role="option"
          class=${`type-option${index === active ? " active" : ""}`} aria-selected=${String(index === active)}
          onMouseDown=${(event) => event.preventDefault()} onClick=${() => add({ name, kind })}>${name}<small>${kind}</small></li>`)}
      </ul>
    <//>
  </div>`;
}
