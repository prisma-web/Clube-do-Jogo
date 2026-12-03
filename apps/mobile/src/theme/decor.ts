import type { TextStyle, ViewStyle } from 'react-native';
import type { ThemeDecor, ThemeDecorShadows } from '@clube-do-jogo/domain';

export function decorSquare(decor: ThemeDecor | null): { borderRadius?: number } {
  return decor?.square ? { borderRadius: 0 } : {};
}

export function decorPanel(decor: ThemeDecor | null, shadow: keyof ThemeDecorShadows = 'card'): ViewStyle {
  if (!decor) return {};
  const edge: ViewStyle = decor.rim ? { borderWidth: decor.rim.width, borderColor: decor.rim.color } : { borderWidth: 0 };
  return { ...decorSquare(decor), ...edge, backgroundColor: decor.panel, boxShadow: decor.shadows[shadow] };
}

export function decorAccentPanel(decor: ThemeDecor | null, shadow: keyof ThemeDecorShadows = 'card'): ViewStyle {
  if (!decor) return {};
  const panel = decorPanel(decor, shadow);
  if (!decor.spine) return panel;
  return { ...panel, borderLeftWidth: shadow === 'dialog' ? decor.spine.dialog : decor.spine.panel, borderLeftColor: decor.ink };
}

export function decorInk(decor: ThemeDecor | null, shadow?: keyof ThemeDecorShadows): ViewStyle {
  if (!decor) return {};
  return {
    ...decorSquare(decor),
    borderColor: decor.ink,
    backgroundColor: decor.ink,
    ...(shadow && { boxShadow: decor.shadows[shadow] }),
  };
}

export function decorInkText(decor: ThemeDecor | null): TextStyle {
  return decor ? { color: decor.onInk } : {};
}

export function decorOutline(decor: ThemeDecor | null): ViewStyle {
  if (!decor) return {};
  return {
    ...decorSquare(decor),
    borderWidth: decor.outline.width,
    ...(decor.outline.style === 'dashed' && { borderStyle: 'dashed' as const }),
    borderColor: decor.line,
    backgroundColor: 'transparent',
  };
}
