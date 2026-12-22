const TYPING = "input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog']";

export function isSearchShortcut(event: KeyboardEvent) {
  if (event.key !== "/" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.target instanceof Element && event.target.closest(TYPING)) return false;
  return !document.querySelector("[role='dialog'][data-state='open']");
}
