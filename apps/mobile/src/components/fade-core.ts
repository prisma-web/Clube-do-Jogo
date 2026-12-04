const STOPS = 12;

export function fadeImage(color: string): string {
  const stops = Array.from({ length: STOPS + 1 }, (_, index) => {
    const position = index / STOPS;
    const alpha = Math.round(Math.min(1, position * position * 1.4) * 255).toString(16).padStart(2, '0');
    return `${color}${alpha} ${Math.round(position * 100)}%`;
  });
  return `linear-gradient(to bottom, ${stops.join(', ')})`;
}
