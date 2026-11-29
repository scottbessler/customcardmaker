import { html, useLayoutEffect, useRef, useState } from "/public/vendor/htm-preact.js";
import { artBackground } from "/public/art.js";
import { TextToolbar, useFieldHelp } from "/public/field-help.js";
import { Mana } from "/public/mana.js";
import { abilities, chapters, costSymbols, formatted, frameParts, frameOf, reminders, rulesSize, tokenize } from "/public/frame.js";
import { SEPARATOR_PATTERN, buildTypeLine, featuresFor, kindOf, parseTypeLine, suggestTypes, withWord } from "/public/types.js";
import { resolveTemplate } from "/public/templates.js";

/** One line of rules text: symbols drawn, reminder text in italics, `[b]`/`[i]`/`[u]` as asked. */
const tokens = (text) =>
  tokenize(text).map((t) => (t.symbol ? html`<${Mana} symbol=${t.symbol} />` : t.text));

const styled = (segment, children) =>
  (segment.b || segment.i || segment.u
    ? html`<span class=${`${segment.b ? "fmt-b " : ""}${segment.i ? "fmt-i " : ""}${segment.u ? "fmt-u" : ""}`}>${children}</span>`
    : children);

function Line({ text }) {
  return html`<p>${formatted(text).map((segment) => styled(segment, reminders(segment.text).map((part) =>
    part.reminder ? html`<i class="reminder">(${tokens(part.text)})</i>` : tokens(part.text))))}</p>`;
}

/** A planeswalker's abilities: a loyalty cost beside each line. */
function Abilities({ text }) {
  return html`<div class="pw-rows">${abilities(text).map(
    ({ cost, text: line }) => html`<div class=${`pw-row${cost ? "" : " pw-static"}`}>
      <span class="pw-cost">${cost}</span>
      <${Line} text=${line} />
    </div>`,
  )}</div>`;
}

/** A saga's reminder text, then each chapter beside its numeral(s). */
function Chapters({ text }) {
  const { reminder, chapters: list } = chapters(text);
  return html`<div class="saga-rows">
    ${reminder.length ? html`<div class="saga-reminder">${reminder.map((line) => html`<${Line} text=${line} />`)}</div>` : null}
    ${list.map(
      ({ marks, lines }) => html`<div class="saga-row">
        <span class="saga-marks">${marks.map((mark) => html`<i class="saga-mark">${mark}</i>`)}</span>
        <div class="saga-text">${lines.map((line) => html`<${Line} text=${line} />`)}</div>
      </div>`,
    )}
  </div>`;
}

/**
 * One printed card. Its size is its container's: every measurement inside is
 * in container-width units, so it renders the same at any scale.
 */
/** The set symbols the stylesheet draws as plain shapes; any other is an icon from `public/set-icons/`. */
const SHAPES = new Set(["circle", "diamond", "shield", "star"]);
/** An icon set symbol: its picture, for the pip to be cut to. */
export const setIconStyle = (id) => `--set-icon:url(/public/set-icons/${id}.svg)`;

/** The colours of a frame's rim and paper tint (see `frameParts`), handed to the stylesheet as custom properties. */
function framePictures(card, frame) {
  const { rim, box } = frameParts(card, frame);
  return `--pin-a:var(--pin-${rim[0]});--pin-b:var(--pin-${rim[1]});--tint-a:var(--box-${box[0]});--tint-b:var(--box-${box[1]})`;
}

/**
 * Where a template puts an element, in card-width units from the frame's own corner.
 * An element with no w/h (a <stat> that is as big as its value) is anchored by its
 * bottom-right corner instead, which is where a printed card's P/T box grows from.
 */
const place = ({ x, y, w, h }) =>
  w == null || h == null
    ? `position:absolute;right:calc(100cqw - var(--fx) - ${x}cqw);bottom:calc(var(--card-h) - var(--fb) - ${y}cqw);left:auto;top:auto`
    : `position:absolute;left:calc(${x}cqw - var(--fx));--part-left:calc(${x}cqw - var(--fx));--part-top:calc(${y}cqw - var(--fy));--part-w:${w}cqw;--part-h:${h}cqw;top:var(--part-top);width:${w}cqw;height:${h}cqw;right:auto;bottom:auto`;

/** The rules text, read the way a template says (plain, as a planeswalker's abilities, a saga's chapters). */
function Rules({ card, as }) {
  if (as === "abilities") return html`<${Abilities} text=${card.rules_text} />`;
  if (as === "chapters") return html`<${Chapters} text=${card.rules_text} />`;
  return (card.rules_text ? card.rules_text.split("\n") : []).map((text) => html`<${Line} text=${text} />`);
}

/**
 * One field edited where it is printed: a real input (or textarea) rendered inside the element
 * that shows the text, so it takes the card's own type and sits exactly where the text is. `edit`
 * says what the part has and how to change it. A field that is always an input (`group` unset)
 * puts the form on its face when it takes the caret; one that swaps in for rendered text (`group`:
 * a cost, the text box) takes the caret as it appears and gives it up with `edit.close`.
 * `value`/`onValue` stand in when what is shown is a piece of the field (half a type line).
 */
function Inline({ edit, name, field = name, multiline = false, placeholder, group, autofocus = false, onCaret, expose, value, onValue, label }) {
  const ref = useRef(null);
  // A cost, rules or type line gets its symbols or completions, in a popup over the card.
  const { bind, popup, openAt } = useFieldHelp(name);
  expose?.(openAt);
  const swapped = Boolean(group);
  useLayoutEffect(() => {
    if (!autofocus) return;
    ref.current.focus();
    ref.current.setSelectionRange(ref.current.value.length, ref.current.value.length);
  }, []);
  // A text area is as tall as what is in it.
  useLayoutEffect(() => {
    if (!multiline) return;
    ref.current.style.height = "auto";
    ref.current.style.height = `${ref.current.scrollHeight}px`;
  });
  const done = () => (swapped ? edit.close(group) : ref.current.blur());
  const props = {
    ref,
    class: `card-inline card-inline-${name}`,
    name,
    spellcheck: false,
    value: value ?? edit.value(field),
    maxLength: edit.max(field),
    placeholder,
    "aria-label": label ?? edit.label(field),
    onInput: (event) => {
      bind.onInput?.(event);
      (onValue ?? ((text) => edit.change(field, text)))(event.currentTarget.value);
    },
    onKeyDown: (event) => {
      if (bind.onKeyDown?.(event)) return;
      if (event.key === "Escape" || (event.key === "Enter" && !multiline)) {
        event.preventDefault();
        event.stopPropagation();
        done();
      }
    },
    onFocus: (event) => { bind.onFocus?.(event); edit.touch(); onCaret?.(event.currentTarget); },
    onBlur: bind.onBlur,
    onClick: bind.onClick,
    onKeyUp: bind.onKeyUp,
  };
  const control = multiline
    ? html`<textarea rows="1" ...${props}></textarea>`
    : html`<input autocomplete="off" ...${props} />`;
  return html`${control}${popup}`;
}

/**
 * One half of the type line as pills and a field to type the next word in: `main` holds the
 * supertypes and card types, `sub` the subtypes. What is typed is offered from the words we know
 * for that half; picking one, or pressing Enter, makes it a pill (filed under the part it is), and
 * Backspace in the empty field takes the last pill back. It reads and writes the one `type_line`,
 * so the card, the pills and the set page are never different copies.
 */
function TypeWords({ edit, part, autofocus = false }) {
  const main = part === "main";
  const line = edit.value("type_line");
  const parts = parseTypeLine(line);
  const words = main
    ? [...parts.supertypes.map((name) => ["supertype", name]), ...parts.types.map((name) => ["type", name])]
    : parts.subtypes.map((name) => ["subtype", name]);
  const kinds = main ? ["supertype", "type"] : ["subtype"];
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const input = useRef(null);
  // Opening the line puts the caret in its first field.
  useLayoutEffect(() => { if (autofocus) input.current.focus(); }, []);
  const options = open && query.trim() ? suggestTypes(parts, query, 40).filter(({ kind }) => kinds.includes(kind)).slice(0, 8) : [];

  const commit = (next) => edit.change("type_line", buildTypeLine(next));
  const reset = () => { setQuery(""); setActive(-1); };
  /** A word we know goes where it belongs; one we do not goes where it was typed. */
  const add = ({ name, kind = kindOf(name) ?? (main ? "type" : "subtype") }) => { commit(withWord(parts, name, kind)); reset(); };
  function addTyped(text) {
    const typed = text.trim();
    if (!typed) return;
    if (SEPARATOR_PATTERN.test(typed)) {
      // A pasted line is read as a line.
      const read = parseTypeLine(typed);
      commit(Object.fromEntries(["supertypes", "types", "subtypes"].map((key) => [key, [...parts[key], ...read[key].filter((word) =>
        !parts[key].some((have) => have.toLowerCase() === word.toLowerCase()))]])));
      reset();
    } else if (main) {
      // Card types are single words, so several typed together are several pills.
      commit(typed.split(/\s+/).reduce((next, word) => withWord(next, word, kindOf(word) ?? "type"), parts));
      reset();
    } else {
      add({ name: typed });
    }
  }
  const removeLast = () => {
    const last = main ? (parts.types.length ? "types" : "supertypes") : "subtypes";
    if (parts[last].length) commit({ ...parts, [last]: parts[last].slice(0, -1) });
  };

  // The suggestions stand under the type line, inside the card (see `.type-popup`), not floating over the page.
  const list = options.length ? html`<ul class="type-popup" role="listbox" aria-label="Type suggestions">
    ${options.map(({ name, kind }, index) => html`<li role="option" class=${`type-option${index === active ? " active" : ""}`}
      aria-selected=${String(index === active)} onMouseDown=${(event) => event.preventDefault()} onClick=${() => { add({ name, kind }); input.current?.focus(); }}>${name}<small>${kind}</small></li>`)}
  </ul>` : null;

  return html`<span class=${`type-words type-words-${part}`} ref=${box} onClick=${(event) => { if (event.target === event.currentTarget) input.current?.focus(); }}>
    ${words.map(([kind, name]) => html`<span class=${`type-pill pill-${kind}`} key=${`${kind}-${name}`}>${name}<button type="button"
      class="pill-remove" tabindex="-1" aria-label=${`Remove ${name}`} onMouseDown=${(event) => event.preventDefault()}
      onClick=${() => commit({ ...parts, [`${kind}s`]: parts[`${kind}s`].filter((have) => have !== name) })}>×</button></span>`)}
    <input ref=${input} class=${`card-inline card-inline-type_${part}`} name=${`type_${part}`} role="combobox" spellcheck="false" autocomplete="off"
      aria-label=${main ? "Card type" : "Subtype"} aria-autocomplete="list" aria-expanded=${String(options.length > 0)}
      placeholder=${words.length ? "" : main ? "Card type" : "Subtype"} maxlength=${edit.max("type_line")} value=${query}
      onInput=${(event) => {
        const text = event.currentTarget.value;
        const word = text.trimEnd();
        // A supertype or card type is a word you can finish with a space; a subtype can have two.
        if (main && text.endsWith(" ") && ["supertype", "type"].includes(kindOf(word) ?? "")) { add({ name: word }); return; }
        setQuery(text);
        setOpen(true);
        setActive(-1);
      }}
      onKeyDown=${(event) => {
        const typed = query.trim();
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setOpen(true);
          setActive((index) => (options.length ? (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length : -1));
        } else if (event.key === "Enter" || event.key === ",") {
          event.preventDefault();
          if (options[active]) add(options[active]);
          else if (typed) addTyped(typed);
          else input.current.blur();
        } else if (event.key === "Tab" && typed && options.length) {
          event.preventDefault();
          add(options[Math.max(active, 0)]);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (open && options.length) setOpen(false);
          else input.current.blur();
        } else if (event.key === "Backspace" && !query) {
          removeLast();
        }
      }}
      onFocus=${() => edit.touch()}
      onBlur=${() => { setOpen(false); addTyped(query); reset(); }} />
  </span>
  ${list}`;
}

/** Power and toughness as the two fields they are, either side of a slash; loyalty and defense are one. */
function StatInputs({ edit, field }) {
  const group = `stat:${field}`;
  if (field !== "power_toughness") return html`<${Inline} edit=${edit} name=${field} group=${group} autofocus placeholder="—" />`;
  const [power = "", ...rest] = edit.value(field).split("/");
  const toughness = rest.join("/");
  const change = (p, t) => edit.change(field, p || t ? `${p}/${t}` : "");
  return html`<${Inline} edit=${edit} name="power" field=${field} group=${group} autofocus label="Power" placeholder="?" value=${power} onValue=${(p) => change(p, toughness)} />
    <b class="stat-slash" aria-hidden="true">/</b>
    <${Inline} edit=${edit} name="toughness" field=${field} group=${group} label="Toughness" placeholder="?" value=${toughness} onValue=${(t) => change(power, t)} />`;
}

/**
 * The text of a field that swaps for an input: its rendered self with a button over it while it is
 * not being edited, and the input (with whatever help it has) while it is. Leaving the input and
 * its popups ends it. (`onfocusout`: this Preact only maps names that are native properties, and
 * `focusout` is not one.)
 */
function Swap({ edit, group, children, edited }) {
  if (!edit) return children;
  if (!edit.active(group)) {
    return html`${children}<button type="button" class="card-edit-target" aria-label=${edit.title(group)} title=${edit.title(group)}
      onClick=${() => edit.open(group)} onFocus=${() => edit.open(group)}></button>`;
  }
  return html`<span class="swap-live" onfocusout=${(event) => {
    // Opening swaps out the button that was clicked, which loses focus on its way out; that is not leaving.
    if (event.target.classList.contains("card-edit-target")) return;
    // The bar of tools and its lists stand beside the box, not in it, but belong to its edit.
    if (event.relatedTarget?.closest?.(".text-toolbar, .reminder-popup")) return;
    if (!event.currentTarget.contains(event.relatedTarget)) edit.close(group);
  }}>${edited}</span>`;
}

/**
 * The rules and flavor text being edited. The one bar of tools over whichever has the caret is
 * drawn by `Part`, which stands it on the box. Symbols are for the rules only.
 */
function TextEditing({ edit, rules, flavor, onCaret, symbols }) {
  return html`${rules ? html`<${Inline} edit=${edit} name="rules_text" multiline group="text" autofocus placeholder="Rules text"
      onCaret=${onCaret} expose=${(openAt) => { symbols.current = openAt; }} />` : null}
    ${flavor ? html`<${Inline} edit=${edit} name="flavor_text" multiline group="text" autofocus=${!rules} placeholder="Flavor text" onCaret=${onCaret} />` : null}`;
}

/**
 * One element of a template's body, drawn with this face's fields — or the second half's,
 * when the element says `face="half"` (the split and adventure layouts).
 */
function Part({ part, card, turned, marker, symbol, symbolMask, editPart }) {
  const style = place(part);
  // Which of a text box's fields has the caret, for the bar of tools that stands on it.
  const [caret, setCaret] = useState(null);
  const symbols = useRef(null);
  const source = part.face === "half" && card.half ? card.half : card;
  const field = (name) => part.fields.find((f) => f.name === name);
  if (part.tag === "art") {
    return html`<div class=${`mtg-art${source.art ? " has-art" : ""}${source.art && source.art_zoom > 100 ? " art-zoomed" : ""}`} style=${`${style}${source.art ? `;${artBackground(source)}` : ""}`}></div>`;
  }
  const edit = editPart?.(source, part.fields.map(({ name }) => name), part.face === "half");
  if (part.tag === "plate" && part.role === "name") {
    return html`<header class="mtg-name" data-part-face=${part.face ?? undefined} style=${style}>
      ${marker && part.face !== "half" ? html`<i class=${`mtg-dfc ${turned ? "dfc-back" : "dfc-front"}`} aria-hidden="true"></i>` : null}
      <span class="mtg-title">${edit && field("name") ? html`<${Inline} edit=${edit} name="name" placeholder="Name" />` : source.name || html`<em>Untitled</em>`}</span>
      ${field("mana_cost") && (!edit || edit.keys.includes("mana_cost")) ? html`<span class=${`mtg-cost${edit?.active("cost") ? " is-editing" : ""}`}><${Swap} edit=${edit} group="cost"
        edited=${html`<${Inline} edit=${edit} name="mana_cost" group="cost" autofocus placeholder="{2}{U}" />`}>${costSymbols(source.mana_cost).map((s) => html`<${Mana} symbol=${s} />`)}<//></span>` : null}
    </header>`;
  }
  if (part.tag === "plate") {
    const typed = edit && field("type_line");
    return html`<div class=${`mtg-type${typed && edit.active("type") ? " is-editing" : ""}`} data-part-face=${part.face ?? undefined} style=${style}>
      ${typed
        ? html`<span class="type-fields"><${Swap} edit=${edit} group="type"
            edited=${html`<${TypeWords} edit=${edit} part="main" autofocus /><b class="type-dash" aria-hidden="true">—</b><${TypeWords} edit=${edit} part="sub" />`}>${source.type_line || html`<em class="ghost">Type line</em>`}<//></span>`
        : html`<span>${source.type_line}</span>`}
      <i class=${`mtg-pip${!symbolMask && !SHAPES.has(symbol) ? " pip-icon" : ""}`} data-symbol=${symbolMask ? "custom" : symbol}
        style=${symbolMask ?? (SHAPES.has(symbol) ? undefined : setIconStyle(symbol))} aria-hidden="true"></i>
      ${edit ? html`<select class="card-rarity" name="rarity" aria-label="Rarity" value=${source.rarity} onChange=${(event) => edit.setRarity(event.currentTarget.value)}>
        ${["common", "uncommon", "rare", "mythic"].map((rarity) => html`<option value=${rarity} selected=${rarity === source.rarity}>${rarity}</option>`)}
      </select>` : null}
    </div>`;
  }
  if (part.tag === "box") {
    const rules = field("rules_text");
    const flavor = field("flavor_text");
    const lines = flavor && source.flavor_text ? source.flavor_text.split("\n") : [];
    const active = edit?.active("text");
    return html`<div class=${`mtg-box${active ? " is-editing" : ""}`} data-part-face=${part.face ?? undefined} style=${style}>
      <${Swap} edit=${edit} group="text" edited=${html`<div class="mtg-rules" style=${`--rules-size:${rulesSize(source)}cqw`}>
        <${TextEditing} edit=${edit} rules=${rules} flavor=${flavor} onCaret=${setCaret} symbols=${symbols} />
      </div>`}>
        <div class="mtg-rules" style=${`--rules-size:${rulesSize(source)}cqw`}>
          ${rules ? html`<${Rules} card=${source} as=${rules.as} />` : null}
          ${lines.length ? html`<div class="mtg-flavor">${lines.map((text) => html`<${Line} text=${text} />`)}</div>` : null}
        </div>
      <//>
    </div>${active && caret ? html`<${TextToolbar} el=${caret} rules=${caret.name === "rules_text"} onSymbols=${(el) => symbols.current?.(el)}
      style=${`${style};height:auto`} />` : null}`;
  }
  // A stat: the first of its fields the card has. On an editable card it is always its inputs, and
  // so is there to be filled in; printed, only if there is a value.
  // When a card has several (a creature planeswalker on one layout), the box shows the one its type line names.
  const asked = new Set(featuresFor(source.type_line ?? "").filter((id) => id !== "power_toughness"));
  const stats = part.fields.filter((f) => f.name !== "type_line" && (edit ? edit.keys.includes(f.name) : source[f.name]));
  const stat = stats.find((f) => asked.has(f.name)) ?? stats[0];
  const filled = part.fields.find((f) => source[f.name]);
  const shown = edit ? stat : filled;
  if (!shown) return null;
  const loyalty = shown.name === "loyalty";
  return html`<div class=${`mtg-pt${loyalty ? " mtg-loyalty" : ""}${edit?.active(`stat:${shown.name}`) ? " is-editing" : ""}`} style=${style}>
    ${edit
      ? html`<${Swap} edit=${edit} group=${`stat:${shown.name}`} edited=${html`<${StatInputs} edit=${edit} field=${shown.name} />`}>${source[shown.name] || html`<span class="ghost">—</span>`}<//>`
      : source[shown.name]}
  </div>`;
}

/**
 * One printed card. Its size is its container's: every measurement inside is
 * in container-width units, so it renders the same at any scale.
 */
export function CardFace({ card: whole, flipped = false, template = "modern", code = "", symbol = "circle", symbolSvg, number = 0, total = 0, selected = false, onClick, onArt, editPart }) {
  // A double-faced card shows one face at a time; the back is a card of its own.
  const turned = flipped && whole.back;
  const card = turned ? whole.back : whole;
  // A back with no cost of its own keeps the front's colour, as printed ones do.
  const frame = card.frame || (turned && !card.mana_cost ? frameOf(whole) : frameOf(card));
  // Which template places the parts, and which look (frame) it wears; a back wears its own.
  // A whole-card picture is the card; the plates and text box go on top of it.
  const scan = card.art && card.art_is_card;
  const { supertypes, types } = parseTypeLine(card.type_line);
  const treatments = scan ? "" : [
    supertypes.includes("Legendary") ? " treatment-legendary" : "",
    types.includes("Enchantment") ? " treatment-enchantment" : "",
    types.includes("Artifact") ? " treatment-artifact" : "",
  ].join("");
  const { layout, look } = resolveTemplate(card.template ? card : { ...card, template: whole.template }, template);
  const symbolMask = symbolSvg
    ? { maskImage: `url("data:image/svg+xml,${encodeURIComponent(symbolSvg)}")` }
    : undefined;
  const marker = Boolean(whole.back);
  const collector = number ? `${String(number).padStart(3, "0")}${total ? `/${String(total).padStart(3, "0")}` : ""}` : "";
  const label = card.name || "Untitled card";
  const Tag = onClick ? "button" : "article";
  const artZones = scan ? [{}] : layout.body.filter((part) => part.tag === "art");
  return html`<${Tag}
    data-orientation=${layout.orientation}
    data-face=${whole.back ? (turned ? "back" : "front") : undefined}
    class=${`mtg-card tpl-${look} lay-${layout.id} frame-${frame} rarity-${card.rarity}${treatments}${whole.back ? " has-back" : ""}${scan ? " art-card" : ""}${scan && card.art_zoom > 100 ? " art-zoomed" : ""}${!scan && frameParts(card, frame).vehicle ? " nx-vehicle" : ""}${scan && card.keep_printed_text ? " art-card-plain" : ""}${selected ? " selected" : ""}`}
    style=${scan ? artBackground(card) : framePictures(card, frame)}
    aria-label=${label}
    aria-pressed=${onClick ? String(selected) : undefined}
    onClick=${onClick}
  >
    <div class="mtg-frame">
      ${layout.body.map((part) => html`<${Part} part=${part} card=${card} turned=${turned} marker=${marker} symbol=${symbol} symbolMask=${symbolMask} editPart=${editPart} />`)}
      ${(() => {
        const edit = editPart?.(card, ["artist"], false);
        return html`<footer class="mtg-foot">
          <span>${collector}${collector && code ? " • " : ""}${code}</span>
          <span class="mtg-artist">${edit
            ? html`<i class="illus">Illus.</i><${Inline} edit=${edit} name="artist" placeholder="Artist" />`
            : card.artist ? `Illus. ${card.artist}` : ""}</span>
        </footer>`;
      })()}
    </div>
    ${onArt ? artZones.map(({ x, y, w, h, face }) => html`<div class="card-art-zone"
      style=${scan ? "inset:0" : `left:${x}cqw;top:${y}cqw;width:${w}cqw;height:${h}cqw`}>
      <button type="button" class="card-art-control" onClick=${() => onArt(face === "half")}
        aria-label=${face === "half" ? "Edit second half art" : "Edit card art"}>Edit art</button>
    </div>`) : null}
  <//>`;
}
