const TEXT_FIELD =
  'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="color"], [type="file"]), textarea, select, [contenteditable="true"]';

export const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

export function ownsFinger(el: Element, style: CSSStyleDeclaration) {
  return (
    style.touchAction === "none" ||
    (el.matches(TEXT_FIELD) && el === document.activeElement) ||
    el.matches('input[type="range"], [role="slider"]')
  );
}
