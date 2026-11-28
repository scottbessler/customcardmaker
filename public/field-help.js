import { html, useLayoutEffect, useRef, useState } from "/public/vendor/htm-preact.js";
import { bracedCost, symbolGroups, symbolsMatching } from "/public/frame.js";
import { Mana } from "/public/mana.js";
import { remindersMatching } from "/public/reminders.js";
import { parseTypeLine, suggestTypes, typeFragment } from "/public/types.js";

/**
 * A list floating beside a field, in the browser's top layer so no card edge, scroll box or
 * `overflow: hidden` can clip it. It sits under its anchor, or over it when there is no room.
 */
export function Popup({ anchor, open, label, above = false, class: className = "", children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const shown = el.matches(":popover-open");
    if (!open || !anchor?.isConnected) {
      if (shown) el.hidePopover();
      return undefined;
    }
    if (!shown) el.showPopover();
    const place = () => {
      const box = anchor.getBoundingClientRect();
      const height = el.offsetHeight;
      const room = (visualViewport?.height ?? innerHeight) - box.bottom - 8;
      const roomAbove = box.top - 8;
      const over = above ? roomAbove >= height || room < height : room < height && roomAbove > height;
      el.style.left = `${Math.max(8, Math.min(box.left, innerWidth - el.offsetWidth - 8))}px`;
      el.style.top = `${over ? Math.max(8, box.top - height - 4) : box.bottom + 4}px`;
    };
    place();
    addEventListener("scroll", place, true);
    addEventListener("resize", place);
    return () => {
      removeEventListener("scroll", place, true);
      removeEventListener("resize", place);
    };
  });
  // Gone with its field: a popover left in the top layer would outlive the page that opened it.
  useLayoutEffect(() => () => { if (ref.current?.matches(":popover-open")) ref.current.hidePopover(); }, []);
  return html`<div ref=${ref} popover="manual" class=${`popup ${className}`} aria-label=${label}>${open ? children : null}</div>`;
}

/** Puts `value` in the field the way typing would, so whatever listens for `input` hears of it. */
function put(el, value, caret) {
  el.value = value;
  el.setSelectionRange(caret, caret);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The `{` still open before the caret, if there is one: where it is and what has been typed after it. */
function openBrace(el) {
  const before = el.value.slice(0, el.selectionStart ?? 0);
  const start = before.lastIndexOf("{");
  if (start < 0) return null;
  const query = before.slice(start + 1);
  return /[}\n\s]/.test(query) ? null : { start, query };
}

const prevent = (event) => event.preventDefault();

/**
 * Symbols for a field that takes them: a `{` opens a list of what can go inside it, narrowed as
 * more is typed; Enter or Tab (or a tap) puts the symbol in and closes the brace. In a mana cost
 * the braces are only for what needs them: `2UU` is `{2}{U}{U}`, while `{10}` and `{W/U}` are
 * typed with them. `kind` is `cost` or `rules`. Spread `bind` on the field, and put `popup` after it.
 */
function useSymbols(kind) {
  const [state, setState] = useState(null);
  const options = state ? symbolsMatching(state.query, kind === "cost") : [];
  const close = () => setState(null);

  function sync(el, { reopen = true } = {}) {
    const brace = reopen ? openBrace(el) : null;
    setState(brace ? { el, ...brace, index: 0 } : null);
  }

  function insert(label) {
    const { el, start, grid } = state;
    // Typed after a `{`: that run is replaced. Opened by a button: whatever is selected is.
    const at = start ?? el.selectionStart;
    const token = `{${label}}`;
    const next = el.value.slice(0, at) + token + el.value.slice(start == null ? el.selectionEnd : el.selectionStart);
    if (el.maxLength > 0 && next.length > el.maxLength) return;
    put(el, next, at + token.length);
    // A grid stays open for the next symbol; a `{` is done once it has its.
    if (grid) setState({ ...state, el });
    else close();
  }

  const bind = {
    onInput(event) {
      const el = event.currentTarget;
      if (kind === "cost") {
        const { value, caret } = bracedCost(el.value, el.selectionStart);
        if (value !== el.value) {
          el.value = value;
          el.setSelectionRange(caret, caret);
        }
      }
      sync(el);
    },
    /** True when the key was this list's, so the field's own handling of it should not run. */
    onKeyDown(event) {
      const el = event.currentTarget;
      if (state && options.length && !state.grid) {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step) {
          event.preventDefault();
          setState({ ...state, index: (state.index + step + options.length) % options.length });
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          event.preventDefault();
          insert(options[state.index]);
          return true;
        }
      }
      if (state && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        return true;
      }
      // A symbol is one thing to the person typing: Backspace takes the whole `{U}` away.
      const caret = el.selectionStart;
      if (event.key === "Backspace" && caret === el.selectionEnd && el.value[caret - 1] === "}") {
        const start = el.value.lastIndexOf("{", caret - 1);
        if (start >= 0 && !el.value.slice(start, caret - 1).includes("}")) {
          event.preventDefault();
          put(el, el.value.slice(0, start) + el.value.slice(caret), start);
          return true;
        }
      }
      return false;
    },
    onBlur: close,
    // On a mana cost, focusing the field offers every symbol, as Nexus does.
    onFocus: (event) => { if (kind === "cost" && !openBrace(event.currentTarget)) openGrid(event.currentTarget); },
    onClick: (event) => { if (!(kind === "cost" && !openBrace(event.currentTarget))) sync(event.currentTarget); },
    onKeyUp: (event) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) sync(event.currentTarget);
    },
  };

  const groups = symbolGroups(kind === "cost");
  const group = groups.find((entry) => entry.id === state?.tab) ?? groups[0];
  const showing = state?.grid ? group.symbols : options;
  const popup = html`<${Popup} anchor=${state?.el} open=${Boolean(state) && showing.length > 0} class="symbol-popup" label="Symbols">
    ${state?.grid ? html`<div class="symbol-tabs" role="tablist" aria-label="Kinds of symbol">
      ${groups.map((entry) => html`<button type="button" role="tab" class=${`symbol-tab${entry === group ? " active" : ""}`} aria-selected=${String(entry === group)}
        onMouseDown=${prevent} onClick=${() => setState({ ...state, tab: entry.id })}>${entry.label}</button>`)}
    </div>` : null}
    <div class="symbol-list" role="listbox" aria-label="Symbols">
      ${showing.map((label, index) => html`<button type="button" role="option" class=${`symbol-key${index === state?.index ? " active" : ""}`}
        data-symbol=${label} aria-label=${label === "T" ? "Tap" : label} aria-selected=${String(index === state?.index)}
        onMouseDown=${prevent} onClick=${() => insert(label)}><${Mana} symbol=${label} /></button>`)}
    </div>
  </${Popup}>`;

  function openGrid(el) {
    setState({ el, start: null, query: "", index: 0, grid: true, tab: "basic" });
  }
  /** Opens every symbol at the caret, for a button that does what typing `{` does. */
  const openAt = (el) => {
    el.focus();
    openGrid(el);
  };
  return { bind, popup, openAt };
}

/**
 * Completion for one half of the type line when each half is its own field on the card: `main`
 * (supertypes and card types) or `sub` (subtypes). `line` is the whole type line, which says
 * which card types are chosen and so which subtypes make sense.
 */
function useTypePartHelp(part, line) {
  const [state, setState] = useState(null);
  const close = () => setState(null);
  const kinds = part === "main" ? ["supertype", "type"] : ["subtype"];
  // The subtype field holds only what follows the dash; a dash is put in front so it is read as one.
  const lead = part === "sub" ? 2 : 0;
  function sync(el) {
    const { start, query } = typeFragment(part === "sub" ? `— ${el.value}` : el.value, el.selectionStart + lead);
    const options = query ? suggestTypes(parseTypeLine(line), query, 40).filter(({ kind }) => kinds.includes(kind)).slice(0, 8) : [];
    setState(options.length ? { el, start: start - lead, options, index: 0 } : null);
  }
  function choose({ name }) {
    const { el, start } = state;
    const end = el.selectionStart;
    const word = part === "main" ? `${name} ` : name;
    const value = el.value.slice(0, start) + word + el.value.slice(end);
    if (el.maxLength > 0 && value.length > el.maxLength) return;
    put(el, value, start + word.length);
  }
  const bind = {
    onInput: (event) => sync(event.currentTarget),
    onKeyDown(event) {
      if (!state) return false;
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (step) {
        event.preventDefault();
        setState({ ...state, index: (state.index + step + state.options.length) % state.options.length });
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        choose(state.options[state.index]);
        return true;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        return true;
      }
      return false;
    },
    onBlur: close,
    onClick: (event) => sync(event.currentTarget),
  };
  const popup = html`<${Popup} anchor=${state?.el} open=${Boolean(state)} class="type-popup" label="Type suggestions">
    <ul class="type-list" role="listbox" aria-label="Type suggestions">
      ${(state?.options ?? []).map(({ name, kind }, index) => html`<li role="option" class=${`type-option${index === state.index ? " active" : ""}`}
        aria-selected=${String(index === state.index)} onMouseDown=${prevent} onClick=${() => choose({ name, kind })}>
        ${name}<small>${kind}</small></li>`)}
    </ul>
  </${Popup}>`;
  return { bind, popup };
}

const none = { bind: {}, popup: null, openAt: undefined };

/**
 * The help a card field gets as it is typed in: symbols for a mana cost or rules text, and
 * completion for each half of the type line. Anything else gets none. The returned `bind` has `onInput`,
 * `onKeyDown` (which answers `true` when the key was the help's) and the rest of what to spread
 * on the field; `popup` goes beside it.
 */
export function useFieldHelp(name, line = "") {
  const symbols = useSymbols(name === "mana_cost" ? "cost" : "rules");
  const main = useTypePartHelp("main", line);
  const sub = useTypePartHelp("sub", line);
  if (name === "mana_cost" || name === "rules_text") return symbols;
  if (name === "type_main") return main;
  if (name === "type_sub") return sub;
  return none;
}

/** Wraps what is selected in `[b]…[/b]` (or `i`, `u`), or puts the pair down with the caret between. */
function wrap(el, tag) {
  const [from, to] = [el.selectionStart, el.selectionEnd];
  const open = `[${tag}]`;
  const next = `${el.value.slice(0, from)}${open}${el.value.slice(from, to)}[/${tag}]${el.value.slice(to)}`;
  if (el.maxLength > 0 && next.length > el.maxLength) return;
  put(el, next, from === to ? from + open.length : to + open.length + 4);
}

/** Puts `text` where the caret is, over any selection. */
function type(el, text) {
  const next = el.value.slice(0, el.selectionStart) + text + el.value.slice(el.selectionEnd);
  if (el.maxLength > 0 && next.length > el.maxLength) return;
  put(el, next, el.selectionStart + text.length);
}

/** A filterable list of keyword abilities; picking one puts the keyword and its reminder text in the field. */
function ReminderPicker({ el, anchor, onDone }) {
  const [query, setQuery] = useState("");
  const filter = useRef(null);
  useLayoutEffect(() => { filter.current?.focus(); }, []);
  const found = remindersMatching(query);
  const done = () => { onDone(); el.focus(); };
  return html`<${Popup} anchor=${anchor} open=${true} class="reminder-popup" label="Reminder text">
    <input ref=${filter} class="reminder-filter" name="reminder-filter" placeholder="Filter keywords" autocomplete="off"
      aria-label="Filter keywords" value=${query} onInput=${(event) => setQuery(event.currentTarget.value)}
      onKeyDown=${(event) => {
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); done(); }
        if (event.key === "Enter" && found[0]) { event.preventDefault(); type(el, `${found[0][0]} (${found[0][1]})`); done(); }
      }} />
    <ul class="reminder-list" role="listbox" aria-label="Keyword abilities">
      ${found.map(([name, text]) => html`<li role="option" class="reminder-option" onMouseDown=${prevent}
        onClick=${() => { type(el, `${name} (${text})`); done(); }}>${name}</li>`)}
    </ul>
  </${Popup}>`;
}

/**
 * The bar that appears over rules or flavor text while it is being edited: bold, italic,
 * underline, a dash, a bullet, and (for rules) symbols and reminder text. It never takes the
 * caret: a press on it is a press on the text.
 */
export function TextToolbar({ el, rules, onSymbols }) {
  const [picking, setPicking] = useState(false);
  if (!el) return null;
  const button = (label, title, run, extra = {}) => html`<button type="button" class=${`text-tool tool-${extra.id ?? label}`} title=${title}
    aria-label=${title} onMouseDown=${prevent} onClick=${run}>${label}</button>`;
  // Under the card, not over it: over it, the bar would cover the type line it sits beneath.
  const under = el.closest(".mtg-card") ?? el;
  return html`<${Popup} anchor=${under} open=${true} class="text-toolbar" label="Text formatting">
    <div class="text-tools" role="toolbar" aria-label="Text formatting">
      ${button("B", "Bold", () => wrap(el, "b"), { id: "b" })}
      ${button("I", "Italic", () => wrap(el, "i"), { id: "i" })}
      ${button("U", "Underline", () => wrap(el, "u"), { id: "u" })}
      ${button("—", "Em dash", () => type(el, "—"), { id: "dash" })}
      ${button("•", "Bullet", () => type(el, "•"), { id: "bullet" })}
      ${rules ? button("{ }", "Symbols", () => onSymbols(el), { id: "symbols" }) : null}
      ${rules ? button("Aa", "Reminder text", () => setPicking(true), { id: "reminder" }) : null}
    </div>
  </${Popup}>${picking ? html`<${ReminderPicker} el=${el} anchor=${under} onDone=${() => setPicking(false)} />` : null}`;
}
