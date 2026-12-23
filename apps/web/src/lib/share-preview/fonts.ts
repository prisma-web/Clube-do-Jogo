export const SHARE_FONTS = {
  text: { name: "Geist SemiBold", file: "Geist-600.ttf" },
  display: { name: "Unbounded ExtraBold,", file: "Unbounded-800.ttf" },
} as const;

export type ShareFace = keyof typeof SHARE_FONTS;
