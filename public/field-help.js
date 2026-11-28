import { html, useLayoutEffect, useRef, useState } from "/public/vendor/htm-preact.js";
import { bracedCost, symbolsMatching } from "/public/frame.js";
import { Mana } from "/public/mana.js";
import { completeLine, suggestInLine, typeFragment } from "/public/types.js";

/**
 * A list floating beside a field, in the browser's top layer so no card edge, scroll box or
 * `overflow: hidden` can clip it. It sits under its anchor, or over it when there is no room.
 */
export function Popup({ anchor, open, label, class: className = "", children }) {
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
      const above = room < height && box.top > height + 8;
      el.style.left = `${Math.max(8, Math.min(box.left, innerWidth - el.offsetWidth - 8))}px`;
      el.style.top = `${above ? box.top - height - 4 : box.bottom + 4}px`;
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
    const { el, start } = state;
    // Typed after a `{`: that run is replaced. Opened by a button: whatever is selected is.
    const at = start ?? el.selectionStart;
    const token = `{${label}}`;
    const next = el.value.slice(0, at) + token + el.value.slice(start == null ? el.selectionEnd : el.selectionStart);
    if (el.maxLength > 0 && next.length > el.maxLength) return;
    put(el, next, at + token.length);
    close();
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
      if (state && options.length) {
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
    onClick: (event) => sync(event.currentTarget),
    onKeyUp: (event) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) sync(event.currentTarget);
    },
  };

  const popup = html`<${Popup} anchor=${state?.el} open=${Boolean(state) && options.length > 0} class="symbol-popup" label="Symbols">
    <div class="symbol-list" role="listbox" aria-label="Symbols">
      ${options.map((label, index) => html`<button type="button" role="option" class=${`symbol-key${index === state?.index ? " active" : ""}`}
        data-symbol=${label} aria-label=${label === "T" ? "Tap" : label} aria-selected=${String(index === state?.index)}
        onMouseDown=${prevent} onClick=${() => insert(label)}><${Mana} symbol=${label} /></button>`)}
    </div>
  </${Popup}>`;

  /** Opens the list at the caret, for a button that does what typing `{` does. */
  const openAt = (el) => {
    el.focus();
    setState({ el, start: null, query: "", index: 0 });
  };
  return { bind, popup, openAt };
}

/** Completion for a type line typed as text: the word at the caret, offered across all three parts. */
function useTypeAhead() {
  const [state, setState] = useState(null);
  const close = () => setState(null);
  const sync = (el) => {
    // Only for a word being typed: an empty one would cover the card with a list nobody asked for.
    const found = typeFragment(el.value, el.selectionStart).query ? suggestInLine(el.value, el.selectionStart) : { options: [] };
    setState(found.options.length ? { el, ...found, index: 0 } : null);
  };
  function choose(option) {
    const { el, start } = state;
    const { value, caret } = completeLine(el.value, start, el.selectionStart, option);
    if (el.maxLength > 0 && value.length > el.maxLength) return;
    put(el, value, caret);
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
    onFocus: (event) => sync(event.currentTarget),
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
 * completion for a type line. Anything else gets none. The returned `bind` has `onInput`,
 * `onKeyDown` (which answers `true` when the key was the help's) and the rest of what to spread
 * on the field; `popup` goes beside it.
 */
export function useFieldHelp(name) {
  const symbols = useSymbols(name === "mana_cost" ? "cost" : "rules");
  const types = useTypeAhead();
  if (name === "mana_cost" || name === "rules_text") return symbols;
  if (name === "type_line") return types;
  return none;
}
