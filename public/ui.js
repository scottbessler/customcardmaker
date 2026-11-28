import { html, useEffect, useRef } from "/public/vendor/htm-preact.js";
import { limits } from "/public/card-model.js";

export function Field({ label, count, action, children }) {
  return html`<label class=${action ? "has-action" : undefined}>
    <span class="field-label">${label}${count === undefined ? null : html`<small class="count">${count}</small>`}</span>
    ${children}
    ${action}
  </label>`;
}

export function fieldProps(card, key, onChange) {
  return {
    value: card[key],
    maxLength: limits[key],
    onInput: (event) => onChange({ ...card, [key]: event.currentTarget.value }),
  };
}

export function Confirm({ open, title, body, action, onConfirm, onCancel }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return html`<dialog ref=${ref} class="confirm-dialog" onCancel=${onCancel}>
    <div>
      <h2>${title}</h2>
      <p>${body}</p>
      <footer>
        <button type="button" class="quiet confirm-cancel" onClick=${onCancel}>Keep it</button>
        <button type="button" class="danger confirm-accept" onClick=${onConfirm}>${action}</button>
      </footer>
    </div>
  </dialog>`;
}
