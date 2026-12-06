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

export class FingerSpeed {
  private samples: Array<readonly [at: number, position: number]> = [];

  add(at: number, position: number) {
    this.samples.push([at, position]);
    if (this.samples.length > 12) this.samples.shift();
  }

  at(now: number) {
    const first = this.samples.find(([at]) => now - at < 100);
    const last = this.samples.at(-1);
    return first && last && last[0] > first[0] ? (last[1] - first[1]) / (last[0] - first[0]) : 0;
  }
}
