export function openModalDialog(el: HTMLDialogElement | null): void {
  if (!el) return;
  if (el.open) return;
  if (typeof el.showModal === 'function') {
    el.showModal();
  } else {
    el.setAttribute('open', '');
  }
}

export function closeModalDialog(el: HTMLDialogElement | null): void {
  if (!el) return;
  if (typeof el.close === 'function') {
    if (el.open) el.close();
  } else {
    el.removeAttribute('open');
  }
}
