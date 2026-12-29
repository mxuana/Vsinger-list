const releaseGuards = new WeakMap<HTMLDialogElement, () => void>();

export function openDialogSafely(dialog: HTMLDialogElement | null) {
  if (!dialog || dialog.hasAttribute('open')) return;
  if (typeof dialog.showModal === 'function') {
    try {
      dialog.showModal();
      return;
    } catch {
      // Some embedded browsers expose the API without a working top layer.
    }
  }
  dialog.setAttribute('data-fallback', '');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('open', '');
  // The shadow emulates a backdrop visually. Prevent click-through on older browsers.
  const doc = dialog.ownerDocument;
  const blockOutside = (event: Event) => {
    if (dialog.contains(event.target as Node)) return;
    event.preventDefault();
    event.stopPropagation();
    dialog.querySelector<HTMLElement>('input, textarea, button')?.focus();
  };
  doc.addEventListener('click', blockOutside, true);
  doc.addEventListener('focusin', blockOutside, true);
  releaseGuards.set(dialog, () => {
    doc.removeEventListener('click', blockOutside, true);
    doc.removeEventListener('focusin', blockOutside, true);
  });
}

export function closeDialogSafely(dialog: HTMLDialogElement | null) {
  if (!dialog) return;
  if (!dialog.hasAttribute('data-fallback') && typeof dialog.close === 'function') {
    dialog.close();
  } else {
    releaseGuards.get(dialog)?.();
    releaseGuards.delete(dialog);
    dialog.removeAttribute('open');
  }
}
