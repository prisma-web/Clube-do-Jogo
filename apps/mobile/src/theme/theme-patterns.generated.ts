export const themePatterns = {
  "original-grid": {
    "viewBox": "0 0 56 56",
    "defs": "",
    "body": "<path d=\"M28 7 35 14 28 21 21 14Z\" fill=\"none\" stroke=\"#f5f5f7\" stroke-opacity=\".22\" stroke-width=\"1\"/><path d=\"M7 35h14M14 28v14M42 31v2M42 39v2M38 36h2M46 36h2\" stroke=\"#f5f5f7\" stroke-opacity=\".14\" stroke-linecap=\"round\"/>"
  },
  "deluxe-lattice": {
    "viewBox": "0 0 120 120",
    "defs": "",
    "body": "<g fill=\"none\" stroke=\"#d3b563\"><path d=\"M0 0 120 120M120 0 0 120\" stroke-opacity=\".15\"/><path d=\"M60 45l15 15-15 15-15-15ZM0 -15l15 15-15 15-15-15ZM120 -15l15 15-15 15-15-15ZM0 105l15 15-15 15-15-15ZM120 105l15 15-15 15-15-15Z\" stroke-opacity=\".17\"/><path d=\"M60 51l9 9-9 9-9-9ZM0 -9l9 9-9 9-9-9ZM120 -9l9 9-9 9-9-9ZM0 111l9 9-9 9-9-9ZM120 111l9 9-9 9-9-9Z\" stroke-opacity=\".08\"/></g><path d=\"M60 54l1.4 4.6 4.6 1.4-4.6 1.4-1.4 4.6-1.4-4.6-4.6-1.4 4.6-1.4ZM0 -6l1.4 4.6 4.6 1.4-4.6 1.4-1.4 4.6-1.4-4.6-4.6-1.4 4.6-1.4ZM120 -6l1.4 4.6 4.6 1.4-4.6 1.4-1.4 4.6-1.4-4.6-4.6-1.4 4.6-1.4ZM0 114l1.4 4.6 4.6 1.4-4.6 1.4-1.4 4.6-1.4-4.6-4.6-1.4 4.6-1.4ZM120 114l1.4 4.6 4.6 1.4-4.6 1.4-1.4 4.6-1.4-4.6-4.6-1.4 4.6-1.4Z\" fill=\"#d3b563\" fill-opacity=\".2\"/>"
  },
  "retro-tech-grid": {
    "viewBox": "0 0 180 150",
    "defs": "",
    "body": "<g fill=\"none\" stroke=\"#4b413d\"><path d=\"M0 .5h180M0 30.5h180M0 60.5h180M0 90.5h180M0 120.5h180M.5 0v150M30.5 0v150M60.5 0v150M90.5 0v150M120.5 0v150M150.5 0v150\" stroke-opacity=\".07\"/><path d=\"m141 43 14 14-14 14-14-14Zm-116 54h18v18H25Z\" stroke-opacity=\".13\"/><path d=\"M111 44v28M97 58h28\" stroke-opacity=\".14\"/></g>"
  },
  "peaceful-island-waves": {
    "viewBox": "0 0 62.5 20",
    "defs": "<path id=\"w\" d=\"M.162 1.593c-.054 0-.108.008-.162.009v8.58c.055-.002.107-.017.163-.017 1.395 0 2.68.567 3.62 1.598l2.049 2.248a13.497 13.497 0 0 0 9.954 4.396c3.78 0 7.408-1.603 9.954-4.396l2.051-2.25a4.832 4.832 0 0 1 3.459-1.581V1.6a13.493 13.493 0 0 0-9.794 4.388l-2.05 2.25a4.844 4.844 0 0 1-3.62 1.597 4.84 4.84 0 0 1-3.619-1.598L10.118 5.99A13.498 13.498 0 0 0 .162 1.593z\"/>",
    "body": "<g fill=\"#fff\" transform=\"matrix(1 -.32 0 1 0 0)\"><use href=\"#w\" x=\"-31.25\" y=\"-20\"/><use href=\"#w\" x=\"-31.25\" y=\"0\"/><use href=\"#w\" x=\"-31.25\" y=\"20\"/><use href=\"#w\" x=\"-31.25\" y=\"40\"/><use href=\"#w\" x=\"0\" y=\"-20\"/><use href=\"#w\" x=\"0\" y=\"0\"/><use href=\"#w\" x=\"0\" y=\"20\"/><use href=\"#w\" x=\"0\" y=\"40\"/><use href=\"#w\" x=\"31.25\" y=\"-20\"/><use href=\"#w\" x=\"31.25\" y=\"0\"/><use href=\"#w\" x=\"31.25\" y=\"20\"/><use href=\"#w\" x=\"31.25\" y=\"40\"/><use href=\"#w\" x=\"62.5\" y=\"-20\"/><use href=\"#w\" x=\"62.5\" y=\"0\"/><use href=\"#w\" x=\"62.5\" y=\"20\"/><use href=\"#w\" x=\"62.5\" y=\"40\"/></g>"
  }
} as const;

export type ThemePatternImage = keyof typeof themePatterns;
