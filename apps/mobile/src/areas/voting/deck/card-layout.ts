export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FlowItem {
  index: number;
  x: number;
  row: number;
}

export function flowRows(widths: readonly number[], maxWidth: number, gap: number): FlowItem[] {
  const out: FlowItem[] = [];
  let x = 0;
  let row = 0;
  widths.forEach((width, index) => {
    if (x > 0 && x + width > maxWidth) {
      row += 1;
      x = 0;
    }
    out.push({ index, x, row });
    x += width + gap;
  });
  return out;
}

export function rowCount(items: readonly FlowItem[]): number {
  return items.length ? items[items.length - 1].row + 1 : 0;
}

export function coverCrop(imageWidth: number, imageHeight: number, box: { width: number; height: number }, at: { x: number; y: number } = { x: 0.5, y: 0.5 }): Box {
  const scale = Math.max(box.width / imageWidth, box.height / imageHeight);
  const width = box.width / scale;
  const height = box.height / scale;
  return { x: (imageWidth - width) * at.x, y: (imageHeight - height) * at.y, width, height };
}

export function containBox(imageWidth: number, imageHeight: number, box: Box): Box {
  const scale = Math.min(box.width / imageWidth, box.height / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

export function coverWindow(stage: Box, ratio: number): Box {
  const room = stage.height * 0.95;
  const width = Math.min(stage.width, room * 0.84 * ratio);
  const height = width / ratio;
  return { x: stage.x + (stage.width - width) / 2, y: stage.y + (room - height) / 2, width, height };
}

export interface LetteringPlan {
  top: number;
  stage: Box;
  bottom: number;
}

export function letteringPlan(
  glass: { width: number; height: number },
  unit: number,
  parts: { titleHeight: number; gem: boolean; genreRows: number; consoleRows: number; hours: boolean },
): LetteringPlan {
  const topRow = unit * 4.4 + Math.max(parts.titleHeight, parts.gem ? unit * 10.3 : 0);
  const blocks: number[] = [];
  if (parts.genreRows) blocks.push(parts.genreRows * unit * 6 + (parts.genreRows - 1) * unit * 1.8);
  if (parts.consoleRows) blocks.push(parts.consoleRows * unit * 4.6 + (parts.consoleRows - 1) * unit);
  if (parts.hours) blocks.push(unit * 3.3 * 1.25);
  const block = blocks.reduce((sum, height) => sum + height, 0) + Math.max(0, blocks.length - 1) * unit * 2.6;
  const bottom = glass.height - unit * 5 - block;
  return { top: topRow, stage: { x: 0, y: topRow, width: glass.width, height: Math.max(0, bottom - topRow) }, bottom };
}
