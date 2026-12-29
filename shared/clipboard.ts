export async function copyToClipboard(text: string, container?: HTMLElement | null): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand inside current top-layer container
  }
  try {
    const host = container || document.body;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    host.appendChild(ta);
    try {
      ta.focus();
      ta.select();
      return Boolean(document.execCommand('copy'));
    } finally {
      host.removeChild(ta);
    }
  } catch {
    return false;
  }
}
