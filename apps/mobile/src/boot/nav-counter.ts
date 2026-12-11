let themed = 0;

export function countThemedRender() {
  themed += 1;
}

export function themedRenders() {
  return themed;
}
