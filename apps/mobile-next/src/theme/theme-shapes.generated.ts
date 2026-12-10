export const themeIds = ["original","deluxe","retro-tech","peaceful-island","luminous-grove","cosmic-campfire"] as const;

export type GeneratedThemeId = (typeof themeIds)[number];

export const themeFonts = {
  "geist": {
    "family": "Geist",
    "weights": [
      400,
      500,
      600,
      700,
      800,
      900
    ],
    "files": {
      "400": "Geist-400.ttf",
      "500": "Geist-500.ttf",
      "600": "Geist-600.ttf",
      "700": "Geist-700.ttf",
      "800": "Geist-800.ttf",
      "900": "Geist-900.ttf"
    },
    "licence": "OFL-1.1"
  },
  "geist-mono": {
    "family": "Geist Mono",
    "weights": [
      400,
      500,
      600,
      700,
      800,
      900
    ],
    "files": {
      "400": "GeistMono-400.ttf",
      "500": "GeistMono-500.ttf",
      "600": "GeistMono-600.ttf",
      "700": "GeistMono-700.ttf",
      "800": "GeistMono-800.ttf",
      "900": "GeistMono-900.ttf"
    },
    "licence": "OFL-1.1"
  },
  "nunito": {
    "family": "Nunito",
    "weights": [
      400,
      500,
      600,
      700,
      800,
      900
    ],
    "files": {
      "400": "Nunito-400.ttf",
      "500": "Nunito-500.ttf",
      "600": "Nunito-600.ttf",
      "700": "Nunito-700.ttf",
      "800": "Nunito-800.ttf",
      "900": "Nunito-900.ttf"
    },
    "licence": "OFL-1.1"
  },
  "fredoka": {
    "family": "Fredoka",
    "weights": [
      500,
      600
    ],
    "files": {
      "500": "Fredoka-500.ttf",
      "600": "Fredoka-600.ttf"
    },
    "licence": "OFL-1.1"
  },
  "gelasio": {
    "family": "Gelasio",
    "weights": [
      400,
      500,
      600,
      700
    ],
    "files": {
      "400": "Gelasio-400.ttf",
      "500": "Gelasio-500.ttf",
      "600": "Gelasio-600.ttf",
      "700": "Gelasio-700.ttf"
    },
    "licence": "OFL-1.1",
    "replaces": "Georgia"
  },
  "domitian": {
    "family": "Domitian",
    "weights": [
      400,
      700
    ],
    "files": {
      "400": "Domitian-400.ttf",
      "700": "Domitian-700.ttf"
    },
    "licence": "OFL-1.1",
    "replaces": "Palatino"
  }
} as const;

export type ThemeFontKey = keyof typeof themeFonts;

export const themeShapes = {
  "original": {
    "scheme": "dark",
    "fonts": {
      "body": "geist",
      "display": "geist",
      "mono": "geist-mono"
    },
    "displayTracking": "-0.022em",
    "colors": {
      "bg": "#0a0a0e",
      "bg-2": "#1c1c24",
      "bg-3": "#272731",
      "bg-raised": "#222229",
      "label": "#f5f5f7",
      "accent": "#f5f5f7",
      "accent-fg": "#0a0a0e",
      "accent-text": "#f5f5f7",
      "red": "#ff453a",
      "orange": "#ff9f0a",
      "yellow": "#ffd60a",
      "green": "#30d158",
      "mint": "#63e6e2",
      "teal": "#40c8e0",
      "blue": "#0a84ff",
      "indigo": "#5e5ce6",
      "purple": "#bf5af2",
      "pink": "#ff375f",
      "gray": "#8e8e93",
      "red-solid": "#d92d20",
      "scrim": "#0000008c",
      "medal-1-ink": "#2a1600",
      "medal-2-ink": "#12151d",
      "medal-3-ink": "#210b00",
      "label-2": "#f5f5f7b3",
      "label-3": "#f5f5f78f",
      "label-4": "#f5f5f76b",
      "fill": "#f5f5f72b",
      "fill-2": "#f5f5f721",
      "fill-3": "#f5f5f717",
      "fill-4": "#f5f5f70f",
      "separator": "#f5f5f721",
      "accent-solid": "#f5f5f7",
      "accent-soft": "#f5f5f72e",
      "sheet": "#0a0a0e",
      "bubble-mine": "#54545b",
      "button-ink": "#0a0a0e",
      "medal-rest": "#f5f5f721",
      "medal-rest-ink": "#f5f5f7",
      "glass-bg": "#222229",
      "glass-bg-strong": "#222229",
      "glass-edge": "#f5f5f717",
      "rating-star": "#ffd60a"
    },
    "radii": {
      "control": 12,
      "card": 18,
      "sheet": 28,
      "button": 999,
      "field": 999,
      "large": null
    },
    "surfaces": {
      "button-fill": "linear-gradient(180deg, #ffffff, #f5f5f7 45%, #dcdce2) #f5f5f7",
      "button-shadow": "inset 0 1px 0 rgb(255 255 255 / 55%), 0 0 14px rgb(255 255 255 / 22%)",
      "button-soft-shadow": "inset 0 1px 0 rgb(255 255 255 / 9%)",
      "choice-shadow": "none",
      "choice-on-edge": "0px",
      "medal-1": "linear-gradient(145deg, #fff0b3, #f5b82e 55%, #c97f0a)",
      "medal-2": "linear-gradient(145deg, #ffffff, #bcc4d4 55%, #858fa3)",
      "medal-3": "linear-gradient(145deg, #ffc79a, #d9793a 55%, #a34f1c)",
      "medal-radius": "999px",
      "medal-shadow": "inset 0 0 0 1px rgb(255 255 255 / 38%), 0 4px 12px rgb(0 0 0 / 38%)",
      "medal-ring": "none",
      "glass-highlight": "inset 0 0.5px 0 rgb(255 255 255 / 0.1), inset 0 0 0 0.5px rgb(255 255 255 / 0.035)",
      "glass-shadow": "0 8px 32px rgb(0 0 0 / 0.4), 0 1px 3px rgb(0 0 0 / 0.3)",
      "glass-shadow-lg": "0 24px 64px rgb(0 0 0 / 0.55), 0 4px 12px rgb(0 0 0 / 0.35)",
      "glass-blur": "none",
      "card-shadow": "none, none",
      "theme-shadow": "none",
      "theme-ambient": "none",
      "surface-card": "#1c1c24"
    },
    "components": {
      "list-title-color": "#f5f5f7b3",
      "tab-indicator": "#f5f5f717",
      "nav-indicator": "#f5f5f72e"
    },
    "paints": {
      "button-fill": {
        "color": "#f5f5f7",
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 180,
            "stops": [
              {
                "color": "#ffffff",
                "positions": []
              },
              {
                "color": "#f5f5f7",
                "positions": [
                  "45%"
                ]
              },
              {
                "color": "#dcdce2",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-1": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 145,
            "stops": [
              {
                "color": "#fff0b3",
                "positions": []
              },
              {
                "color": "#f5b82e",
                "positions": [
                  "55%"
                ]
              },
              {
                "color": "#c97f0a",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-2": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 145,
            "stops": [
              {
                "color": "#ffffff",
                "positions": []
              },
              {
                "color": "#bcc4d4",
                "positions": [
                  "55%"
                ]
              },
              {
                "color": "#858fa3",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-3": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 145,
            "stops": [
              {
                "color": "#ffc79a",
                "positions": []
              },
              {
                "color": "#d9793a",
                "positions": [
                  "55%"
                ]
              },
              {
                "color": "#a34f1c",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      }
    },
    "buttons": {
      "pressDepth": null,
      "filled": {
        "shadow": "inset 0 1px 0 rgb(255 255 255 / 55%), 0 0 14px rgb(255 255 255 / 22%)",
        "pressShadow": null
      },
      "gray": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 1px 0 rgb(255 255 255 / 9%)",
        "pressShadow": null
      },
      "tinted": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 1px 0 rgb(255 255 255 / 9%)",
        "pressShadow": null
      },
      "destructive": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 1px 0 rgb(255 255 255 / 9%)",
        "pressShadow": null
      }
    },
    "pattern": {
      "image": "original-grid",
      "size": "56px 56px",
      "opacity": 0.16
    },
    "sections": null,
    "scene": null
  },
  "deluxe": {
    "scheme": "dark",
    "fonts": {
      "body": "geist",
      "display": "gelasio",
      "mono": "geist-mono"
    },
    "displayTracking": "0.005em",
    "colors": {
      "bg": "#070807",
      "bg-2": "#181911",
      "bg-3": "#24251b",
      "bg-raised": "#1e1f16",
      "label": "#efe6cf",
      "accent": "#c9a24a",
      "accent-fg": "#171006",
      "accent-text": "#ead58e",
      "red": "#ff453a",
      "orange": "#ff9f0a",
      "yellow": "#ffd60a",
      "green": "#30d158",
      "mint": "#63e6e2",
      "teal": "#40c8e0",
      "blue": "#0a84ff",
      "indigo": "#5e5ce6",
      "purple": "#bf5af2",
      "pink": "#ff375f",
      "gray": "#8e8e93",
      "red-solid": "#d92d20",
      "scrim": "#0000008c",
      "medal-1-ink": "#1f1404",
      "medal-2-ink": "#181915",
      "medal-3-ink": "#1a0b02",
      "label-2": "#efe6cfb3",
      "label-3": "#efe6cf8f",
      "label-4": "#efe6cf6b",
      "fill": "#efe6cf2b",
      "fill-2": "#efe6cf21",
      "fill-3": "#efe6cf17",
      "fill-4": "#efe6cf0f",
      "separator": "#d3b56329",
      "accent-solid": "#c9a24a",
      "accent-soft": "#c9a24a2e",
      "sheet": "#070807",
      "bubble-mine": "#463d20",
      "button-ink": "#1f1404",
      "medal-rest": "#171811",
      "medal-rest-ink": "#d7bb6f",
      "glass-bg": "#1e1f16",
      "glass-bg-strong": "#1e1f16",
      "glass-edge": "#efe6cf17",
      "rating-star": "#d8ba69"
    },
    "radii": {
      "control": 8,
      "card": 14,
      "sheet": 18,
      "button": 8,
      "field": 8,
      "large": 14
    },
    "surfaces": {
      "button-fill": "linear-gradient(106deg, transparent 34%, rgb(255 252 230 / 36%) 45%, transparent 56%), linear-gradient(180deg, #f3dc94, #d9b254 42%, #bb8a31) #d9b254",
      "button-shadow": "inset 0 0 0 1px #8f661f, inset 0 2px 0 rgb(255 248 214 / 72%), inset 0 -2px 0 rgb(104 69 14 / 45%)",
      "button-soft-shadow": "inset 0 0 0 1px rgb(216 186 105 / 30%), inset 0 1px 0 rgb(255 248 214 / 14%)",
      "choice-shadow": "inset 0 0 0 1px rgb(211 181 99 / 16%)",
      "choice-on-edge": "1px",
      "medal-1": "linear-gradient(145deg, #f8e7ab, #cfa147 55%, #8a611d)",
      "medal-2": "linear-gradient(145deg, #f4f3ec, #acada5 58%, #74756f)",
      "medal-3": "linear-gradient(145deg, #ecb683, #b87b46 58%, #6b3f1e)",
      "medal-radius": "32% 32% 50% 50% / 28% 28% 60% 60%",
      "medal-shadow": "inset 1px 1px 1px rgb(255 250 218 / 62%), inset -2px -3px 5px rgb(70 44 10 / 42%)",
      "medal-ring": "none",
      "glass-highlight": "inset 0 0.5px 0 rgb(255 255 255 / 0.1), inset 0 0 0 0.5px rgb(255 255 255 / 0.035)",
      "glass-shadow": "0 8px 32px rgb(0 0 0 / 0.4), 0 1px 3px rgb(0 0 0 / 0.3)",
      "glass-shadow-lg": "0 24px 64px rgb(0 0 0 / 0.55), 0 4px 12px rgb(0 0 0 / 0.35)",
      "glass-blur": "none",
      "card-shadow": "0 0 0 1px rgb(211 181 99 / 15%)",
      "theme-shadow": "0 18px 46px rgb(0 0 0 / 42%)",
      "theme-ambient": "linear-gradient(180deg, rgb(197 160 64 / 6%), transparent 22%)",
      "surface-card": "linear-gradient(180deg, rgb(211 181 99 / 6%), transparent) 0 0 / 100% 72px no-repeat, #181911"
    },
    "components": {
      "list-title-color": "#d8ba69",
      "tab-indicator": "#c9a24a33",
      "nav-indicator": "#c9a24a2e",
      "heading-font": "gelasio",
      "heading-tracking": ".01em",
      "panel-edge": "#d3b5632e",
      "panel-fill": "linear-gradient(180deg, rgb(211 181 99 / 6%), transparent) 0 0 / 100% 72px no-repeat, #181911",
      "panel-shadow": "0 18px 44px rgb(0 0 0 / 38%)",
      "logo-border": "1px solid rgb(224 195 113 / 55%)",
      "logo-fill": "#0d0f0d",
      "logo-ink": "#d8ba69",
      "logo-shadow": "none",
      "topbar-shadow": "inset 0 -1px 0 rgb(211 181 99 / 22%)",
      "list-title-font": "gelasio",
      "list-title-variant": "small-caps",
      "list-title-tracking": ".14em",
      "list-title-case": "lowercase"
    },
    "paints": {
      "button-fill": {
        "color": "#d9b254",
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 106,
            "stops": [
              {
                "color": "#00000000",
                "positions": [
                  "34%"
                ]
              },
              {
                "color": "#fffce65c",
                "positions": [
                  "45%"
                ]
              },
              {
                "color": "#00000000",
                "positions": [
                  "56%"
                ]
              }
            ],
            "placement": null
          },
          {
            "type": "linear",
            "repeating": false,
            "angle": 180,
            "stops": [
              {
                "color": "#f3dc94",
                "positions": []
              },
              {
                "color": "#d9b254",
                "positions": [
                  "42%"
                ]
              },
              {
                "color": "#bb8a31",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-1": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 145,
            "stops": [
              {
                "color": "#f8e7ab",
                "positions": []
              },
              {
                "color": "#cfa147",
                "positions": [
                  "55%"
                ]
              },
              {
                "color": "#8a611d",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-2": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 145,
            "stops": [
              {
                "color": "#f4f3ec",
                "positions": []
              },
              {
                "color": "#acada5",
                "positions": [
                  "58%"
                ]
              },
              {
                "color": "#74756f",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-3": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 145,
            "stops": [
              {
                "color": "#ecb683",
                "positions": []
              },
              {
                "color": "#b87b46",
                "positions": [
                  "58%"
                ]
              },
              {
                "color": "#6b3f1e",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "theme-ambient": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 180,
            "stops": [
              {
                "color": "#c5a0400f",
                "positions": []
              },
              {
                "color": "#00000000",
                "positions": [
                  "22%"
                ]
              }
            ],
            "placement": null
          }
        ]
      },
      "surface-card": {
        "color": "#181911",
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 180,
            "stops": [
              {
                "color": "#d3b5630f",
                "positions": []
              },
              {
                "color": "#00000000",
                "positions": []
              }
            ],
            "placement": {
              "position": [
                "0",
                "0"
              ],
              "size": [
                "100%",
                "72px"
              ],
              "repeat": "no-repeat"
            }
          }
        ]
      },
      "panel-fill": {
        "color": "#181911",
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 180,
            "stops": [
              {
                "color": "#d3b5630f",
                "positions": []
              },
              {
                "color": "#00000000",
                "positions": []
              }
            ],
            "placement": {
              "position": [
                "0",
                "0"
              ],
              "size": [
                "100%",
                "72px"
              ],
              "repeat": "no-repeat"
            }
          }
        ]
      }
    },
    "buttons": {
      "pressDepth": null,
      "filled": {
        "shadow": "inset 0 0 0 1px #8f661f, inset 0 2px 0 rgb(255 248 214 / 72%), inset 0 -2px 0 rgb(104 69 14 / 45%)",
        "pressShadow": null
      },
      "gray": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 0 0 1px rgb(216 186 105 / 30%), inset 0 1px 0 rgb(255 248 214 / 14%)",
        "pressShadow": null
      },
      "tinted": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 0 0 1px rgb(216 186 105 / 30%), inset 0 1px 0 rgb(255 248 214 / 14%)",
        "pressShadow": null
      },
      "destructive": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 0 0 1px rgb(216 186 105 / 30%), inset 0 1px 0 rgb(255 248 214 / 14%)",
        "pressShadow": null
      }
    },
    "pattern": {
      "image": "deluxe-lattice",
      "size": "120px 120px",
      "opacity": 0.5
    },
    "sections": null,
    "scene": null
  },
  "retro-tech": {
    "scheme": "light",
    "fonts": {
      "body": "geist-mono",
      "display": "geist-mono",
      "mono": "geist-mono"
    },
    "displayTracking": "-0.01em",
    "colors": {
      "bg": "#c7c1aa",
      "bg-2": "#e2dcc8",
      "bg-3": "#d5cfb9",
      "bg-raised": "#ece7d6",
      "label": "#332d2a",
      "accent": "#4b413d",
      "accent-fg": "#f4efdc",
      "accent-text": "#38302d",
      "red": "#ff3b30",
      "orange": "#ff9500",
      "yellow": "#ffcc00",
      "green": "#34c759",
      "mint": "#00c7be",
      "teal": "#30b0c7",
      "blue": "#007aff",
      "indigo": "#5856d6",
      "purple": "#af52de",
      "pink": "#c2183a",
      "gray": "#8e8e93",
      "red-solid": "#d70015",
      "scrim": "#0000003d",
      "medal-1-ink": "#f4efdc",
      "medal-2-ink": "#f4efdc",
      "medal-3-ink": "#f4efdc",
      "label-2": "#332d2ae0",
      "label-3": "#332d2ad6",
      "label-4": "#332d2a9e",
      "fill": "#332d2a2b",
      "fill-2": "#332d2a21",
      "fill-3": "#332d2a17",
      "fill-4": "#332d2a0f",
      "separator": "#4b413d47",
      "accent-solid": "#4b413d",
      "accent-soft": "#4b413d2e",
      "sheet": "#c7c1aa",
      "bubble-mine": "#afa799",
      "button-ink": "#f4efdc",
      "medal-rest": "#00000000",
      "medal-rest-ink": "#4b413d",
      "glass-bg": "#ece7d6",
      "glass-bg-strong": "#ece7d6",
      "glass-edge": "#332d2a17",
      "rating-star": "#d27e09"
    },
    "radii": {
      "control": 2,
      "card": 2,
      "sheet": 4,
      "button": 2,
      "field": 2,
      "large": 2
    },
    "surfaces": {
      "button-fill": "#4b413d",
      "button-shadow": "3px 3px 0 rgb(75 65 61 / 26%)",
      "button-soft-shadow": "3px 3px 0 rgb(75 65 61 / 14%)",
      "choice-shadow": "inset 0 0 0 1px rgb(75 65 61 / 34%)",
      "choice-on-edge": "2px",
      "medal-1": "#4b413d",
      "medal-2": "#665c55",
      "medal-3": "#805746",
      "medal-radius": "0",
      "medal-shadow": "inset 0 0 0 2px rgb(244 239 220 / 34%), 3px 3px 0 rgb(75 65 61 / 22%)",
      "medal-ring": "none",
      "glass-highlight": "inset 0 0.5px 0 rgb(255 255 255 / 0.85), inset 0 0 0 0.5px rgb(255 255 255 / 0.3)",
      "glass-shadow": "0 8px 32px rgb(0 0 0 / 0.08), 0 1px 3px rgb(0 0 0 / 0.06)",
      "glass-shadow-lg": "0 24px 64px rgb(0 0 0 / 0.16), 0 4px 12px rgb(0 0 0 / 0.08)",
      "glass-blur": "none",
      "card-shadow": "4px 4px 0 rgb(75 65 61 / 18%)",
      "theme-shadow": "5px 5px 0 rgb(75 65 61 / 16%)",
      "theme-ambient": "linear-gradient(180deg, rgb(244 239 216 / 38%), transparent 38%)",
      "surface-card": "#e2dcc8"
    },
    "components": {
      "list-title-color": "#332d2ae0",
      "tab-indicator": "#4b413d",
      "nav-indicator": "#4b413d",
      "control-case": "uppercase",
      "control-tracking": ".045em",
      "tab-label-size": "12px",
      "tab-label-case": "uppercase",
      "tab-label-tracking": ".012em",
      "panel-border": "0",
      "panel-radius": "0",
      "panel-fill": "#e2dcc8",
      "panel-shadow": "5px 5px 0 rgb(75 65 61 / 16%)",
      "logo-border": "0",
      "logo-radius": "0",
      "logo-fill": "#4b413d",
      "logo-ink": "#d8d2bc",
      "logo-shadow": "3px 3px 0 rgb(75 65 61 / 20%)",
      "badge-medal-radius": "0",
      "badge-medal-edge": "#4b413d",
      "badge-medal-shadow": "2px 2px 0 rgb(75 65 61 / 25%)",
      "badge-cover-radius": "0",
      "badge-cover-filter": "sepia(.25)",
      "tab-active-ink": "#f4efdc",
      "nav-active-ink": "#f4efdc",
      "focus-style": "dashed",
      "brand-tracking": "-.06em",
      "button-soft-fill": "#d9d2bb"
    },
    "paints": {
      "theme-ambient": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 180,
            "stops": [
              {
                "color": "#f4efd861",
                "positions": []
              },
              {
                "color": "#00000000",
                "positions": [
                  "38%"
                ]
              }
            ],
            "placement": null
          }
        ]
      }
    },
    "buttons": {
      "pressDepth": null,
      "filled": {
        "shadow": "3px 3px 0 rgb(75 65 61 / 26%)",
        "pressShadow": null
      },
      "gray": {
        "paint": null,
        "fill": "#d9d2bb",
        "ink": null,
        "shadow": "3px 3px 0 rgb(75 65 61 / 14%)",
        "pressShadow": null
      },
      "tinted": {
        "paint": null,
        "fill": "#d9d2bb",
        "ink": null,
        "shadow": "3px 3px 0 rgb(75 65 61 / 14%)",
        "pressShadow": null
      },
      "destructive": {
        "paint": null,
        "fill": "#d9d2bb",
        "ink": null,
        "shadow": "3px 3px 0 rgb(75 65 61 / 14%)",
        "pressShadow": null
      }
    },
    "pattern": {
      "image": "retro-tech-grid",
      "size": "180px 150px",
      "opacity": 0.5
    },
    "sections": null,
    "scene": null
  },
  "peaceful-island": {
    "scheme": "light",
    "fonts": {
      "body": "nunito",
      "display": "fredoka",
      "mono": "geist-mono"
    },
    "displayTracking": "0",
    "colors": {
      "bg": "#dff1e2",
      "bg-2": "#fff8e7",
      "bg-3": "#f5e9c8",
      "bg-raised": "#fffbf0",
      "label": "#4a3726",
      "accent": "#17766c",
      "accent-fg": "#ffffff",
      "accent-text": "#0c574e",
      "red": "#ff3b30",
      "orange": "#d9791a",
      "yellow": "#f7d154",
      "green": "#2f7d32",
      "mint": "#00c7be",
      "teal": "#30b0c7",
      "blue": "#007aff",
      "indigo": "#5856d6",
      "purple": "#af52de",
      "pink": "#e0628f",
      "gray": "#8e8e93",
      "red-solid": "#d70015",
      "scrim": "#4a372661",
      "medal-1-ink": "#553806",
      "medal-2-ink": "#35463e",
      "medal-3-ink": "#3d1c06",
      "label-2": "#5f4b37",
      "label-3": "#614c3a",
      "label-4": "#4a372699",
      "fill": "#e8d8c0",
      "fill-2": "#eee0c9",
      "fill-3": "#f2e7d3",
      "fill-4": "#f6ecdb",
      "separator": "#8a5a342e",
      "accent-solid": "#17766c",
      "accent-soft": "#c6e4d4",
      "sheet": "#f8ecd2",
      "bubble-mine": "#cdeaa9",
      "button-ink": "#4a3726",
      "medal-rest": "#fff8e7",
      "medal-rest-ink": "#4a3726",
      "glass-bg": "#fffbf0",
      "glass-bg-strong": "#fffbf0",
      "glass-edge": "#fffdf7",
      "rating-star": "#f2c230",
      "island-paper": "#fff8e7",
      "island-rim": "#fffdf7",
      "island-ink": "#4a3726",
      "island-nook": "#f7d154",
      "island-nook-step": "#d4a72c",
      "island-bell": "#f2c230",
      "island-bell-edge": "#a8740f"
    },
    "radii": {
      "control": 16,
      "card": 28,
      "sheet": 32,
      "button": 999,
      "field": 999,
      "large": 28
    },
    "surfaces": {
      "button-fill": "repeating-linear-gradient(135deg, #f7d154 0 10px, #f9d965 10px 20px) #f7d154",
      "button-shadow": "0 3px 0 #d4a72c",
      "button-soft-shadow": "0 3px 0 #d8c7a3",
      "choice-shadow": "0 2px 0 rgb(142 112 66 / 16%)",
      "choice-on-edge": "0px",
      "medal-1": "linear-gradient(145deg, #ffe781, #efb83b)",
      "medal-2": "linear-gradient(145deg, #f5f4ec, #b3c2bb)",
      "medal-3": "linear-gradient(145deg, #f3bd88, #cf8650)",
      "medal-radius": "45% 55% 48% 52%",
      "medal-shadow": "inset 0 0 0 3px #fff9e8, 0 4px 0 rgb(105 92 55 / 22%)",
      "medal-ring": "none",
      "glass-highlight": "inset 0 0 0 0 transparent",
      "glass-shadow": "0 4px 0 rgb(142 112 66 / 18%), 0 14px 24px -14px rgb(46 92 70 / 30%)",
      "glass-shadow-lg": "0 5px 0 rgb(142 112 66 / 18%), 0 22px 40px -18px rgb(46 92 70 / 34%)",
      "glass-blur": "none",
      "card-shadow": "0 4px 0 rgb(142 112 66 / 18%)",
      "theme-shadow": "0 4px 0 rgb(142 112 66 / 18%)",
      "theme-ambient": "none",
      "surface-card": "#fff8e7"
    },
    "components": {
      "list-title-color": "#0f5e55",
      "tab-indicator": "#8ed6d3",
      "nav-indicator": "#8ed6d38c",
      "heading-font": "fredoka",
      "heading-weight": "600",
      "subheading-font": "fredoka",
      "subheading-weight": "600",
      "card-fill": "#fff8e7",
      "panel-border": "3px solid #fffdf7",
      "panel-paper": "#fff8e7",
      "panel-shadow": "0 4px 0 rgb(142 112 66 / 18%)",
      "main-card-border": "3px solid #fffdf7",
      "main-card-shadow": "0 4px 0 rgb(142 112 66 / 18%)",
      "list-title-font": "fredoka",
      "list-title-size": "1rem",
      "list-title-weight": "600",
      "list-title-tracking": "0",
      "list-title-case": "none",
      "button-soft-stripe": "#fdf3dc",
      "button-soft-stripe-light": "#fffaf0",
      "button-soft-step": "#d8c7a3",
      "button-soft-ink": "#4a3726",
      "button-tinted-stripe": "#a5dcda",
      "button-tinted-stripe-light": "#b4e4e2",
      "button-tinted-step": "#72b8b5",
      "button-destructive-stripe": "#f6c0b1",
      "button-destructive-stripe-light": "#f9cdc1",
      "button-destructive-step": "#d6907f",
      "button-destructive-ink": "#7a1f1a",
      "button-fill-step": "#d4a72c",
      "button-press-depth": "2px",
      "rating-star-fill": "#f2c230",
      "rating-star-stroke": "#a8740f",
      "logo-radius": "46% 54% 50% 50% / 56% 44% 56% 44%",
      "logo-fill": "#f7d154",
      "logo-ink": "#4a3726",
      "logo-shadow": "0 3px 0 #d4a72c",
      "topbar-fill": "#fff8e7",
      "topbar-blur": "none",
      "topbar-shadow": "none",
      "topbar-scallop": "#8e704229",
      "tabbar-border": "3px solid #fffdf7",
      "tabbar-fill": "#fff8e7",
      "sidebar-border": "3px solid #fffdf7",
      "sidebar-fill": "#fff8e7",
      "tabbar-radius": "26px",
      "tabbar-label-font": "fredoka",
      "tabbar-label-size": "11px",
      "tabbar-label-weight": "600",
      "tab-indicator-radius": "19px",
      "tab-active-ink": "#4a3726",
      "tabbar-fade": "none",
      "button-focus-color": "#4a3726",
      "focus-style": "dashed",
      "sheet-fill": "#e0cca3",
      "sheet-fill-2": "#e6d4ae",
      "sheet-fill-3": "#ecdcb9",
      "sheet-fill-4": "#f1e3c4"
    },
    "paints": {
      "button-fill": {
        "color": "#f7d154",
        "layers": [
          {
            "type": "linear",
            "repeating": true,
            "angle": 135,
            "stops": [
              {
                "color": "#f7d154",
                "positions": [
                  "0",
                  "10px"
                ]
              },
              {
                "color": "#f9d965",
                "positions": [
                  "10px",
                  "20px"
                ]
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-1": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 145,
            "stops": [
              {
                "color": "#ffe781",
                "positions": []
              },
              {
                "color": "#efb83b",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-2": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 145,
            "stops": [
              {
                "color": "#f5f4ec",
                "positions": []
              },
              {
                "color": "#b3c2bb",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-3": {
        "color": null,
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 145,
            "stops": [
              {
                "color": "#f3bd88",
                "positions": []
              },
              {
                "color": "#cf8650",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      }
    },
    "buttons": {
      "pressDepth": 2,
      "filled": {
        "shadow": "0 3px 0 #d4a72c",
        "pressShadow": "0 1px 0 #d4a72c"
      },
      "gray": {
        "paint": {
          "color": "#fdf3dc",
          "layers": [
            {
              "type": "linear",
              "repeating": true,
              "angle": 135,
              "stops": [
                {
                  "color": "#fdf3dc",
                  "positions": [
                    "0",
                    "10px"
                  ]
                },
                {
                  "color": "#fffaf0",
                  "positions": [
                    "10px",
                    "20px"
                  ]
                }
              ],
              "placement": null
            }
          ]
        },
        "fill": null,
        "ink": "#4a3726",
        "shadow": "0 3px 0 #d8c7a3",
        "pressShadow": "0 1px 0 #d8c7a3"
      },
      "tinted": {
        "paint": {
          "color": "#a5dcda",
          "layers": [
            {
              "type": "linear",
              "repeating": true,
              "angle": 135,
              "stops": [
                {
                  "color": "#a5dcda",
                  "positions": [
                    "0",
                    "10px"
                  ]
                },
                {
                  "color": "#b4e4e2",
                  "positions": [
                    "10px",
                    "20px"
                  ]
                }
              ],
              "placement": null
            }
          ]
        },
        "fill": null,
        "ink": "#4a3726",
        "shadow": "0 3px 0 #72b8b5",
        "pressShadow": "0 1px 0 #72b8b5"
      },
      "destructive": {
        "paint": {
          "color": "#f6c0b1",
          "layers": [
            {
              "type": "linear",
              "repeating": true,
              "angle": 135,
              "stops": [
                {
                  "color": "#f6c0b1",
                  "positions": [
                    "0",
                    "10px"
                  ]
                },
                {
                  "color": "#f9cdc1",
                  "positions": [
                    "10px",
                    "20px"
                  ]
                }
              ],
              "placement": null
            }
          ]
        },
        "fill": null,
        "ink": "#7a1f1a",
        "shadow": "0 3px 0 #d6907f",
        "pressShadow": "0 1px 0 #d6907f"
      }
    },
    "pattern": {
      "image": "peaceful-island-waves",
      "size": "200px 64px",
      "opacity": 0.3
    },
    "sections": {
      "clube": {
        "section": "#8ed6d3",
        "section-deep": "#0f5e55",
        "list-title-color": "#0f5e55",
        "tab-indicator": "#8ed6d3",
        "nav-indicator": "#8ed6d38c"
      },
      "buscar": {
        "section": "#a9d97a",
        "section-deep": "#2c5f1f",
        "list-title-color": "#2c5f1f",
        "tab-indicator": "#a9d97a",
        "nav-indicator": "#a9d97a8c"
      },
      "biblioteca": {
        "section": "#f7b96a",
        "section-deep": "#7a3d08",
        "list-title-color": "#7a3d08",
        "tab-indicator": "#f7b96a",
        "nav-indicator": "#f7b96a8c"
      },
      "inicio": {
        "section": "#f7d154",
        "section-deep": "#654703",
        "list-title-color": "#654703",
        "tab-indicator": "#f7d154",
        "nav-indicator": "#f7d1548c"
      }
    },
    "scene": null
  },
  "luminous-grove": {
    "scheme": "dark",
    "fonts": {
      "body": "geist",
      "display": "domitian",
      "mono": "geist-mono"
    },
    "displayTracking": "0",
    "colors": {
      "bg": "#030a16",
      "bg-2": "#061e33",
      "bg-3": "#0d2b43",
      "bg-raised": "#09263d",
      "label": "#e8fbff",
      "accent": "#40c9e3",
      "accent-fg": "#03111e",
      "accent-text": "#b7f3fb",
      "red": "#ff453a",
      "orange": "#ff9f0a",
      "yellow": "#ffd60a",
      "green": "#30d158",
      "mint": "#63e6e2",
      "teal": "#40c8e0",
      "blue": "#0a84ff",
      "indigo": "#5e5ce6",
      "purple": "#bf5af2",
      "pink": "#ff375f",
      "gray": "#8e8e93",
      "red-solid": "#d92d20",
      "scrim": "#0000008c",
      "medal-1-ink": "#042035",
      "medal-2-ink": "#07162e",
      "medal-3-ink": "#100c2d",
      "label-2": "#e8fbffc2",
      "label-3": "#e8fbff9e",
      "label-4": "#e8fbff6b",
      "fill": "#e8fbff36",
      "fill-2": "#e8fbff29",
      "fill-3": "#e8fbff1f",
      "fill-4": "#e8fbff14",
      "separator": "#e8fbff2b",
      "accent-solid": "#40c9e3",
      "accent-soft": "#40c9e32e",
      "sheet": "#030a16",
      "bubble-mine": "#154a61",
      "button-ink": "#03192c",
      "medal-rest": "#0d3148cc",
      "medal-rest-ink": "#bff7ff",
      "glass-bg": "#09263d",
      "glass-bg-strong": "#09263d",
      "glass-edge": "#e8fbff17",
      "rating-star": "#8fe9ff",
      "spirit": "#8fe9ff",
      "spirit-core": "#e6fbff"
    },
    "radii": {
      "control": 14,
      "card": 22,
      "sheet": 28,
      "button": 999,
      "field": 999,
      "large": null
    },
    "surfaces": {
      "button-fill": "radial-gradient(ellipse 72% 130% at 50% 36%, #c2f2ff, #62d0f7 46%, #2b9fe2) #62d0f7",
      "button-shadow": "inset 0 1px 1px rgb(255 255 255 / 80%), 0 0 0 1px rgb(120 225 250 / 35%), 0 0 18px rgb(56 182 240 / 48%)",
      "button-soft-shadow": "inset 0 1px 1px rgb(190 244 255 / 24%), 0 0 0 1px rgb(120 225 250 / 12%)",
      "choice-shadow": "inset 0 0 0 1px rgb(137 224 240 / 12%)",
      "choice-on-edge": "1px",
      "medal-1": "radial-gradient(circle at 34% 26%, #ffffff, #bff7ff 30%, #4cc4de 68%, #1a6f90)",
      "medal-2": "radial-gradient(circle at 34% 26%, #eef5ff, #a5c0ee 46%, #5f7bb5)",
      "medal-3": "radial-gradient(circle at 34% 26%, #e6e2ff, #a397ea 46%, #5c50a8)",
      "medal-radius": "52% 48% 55% 45% / 43% 57% 46% 54%",
      "medal-shadow": "inset 0 1px rgb(255 255 255 / 60%), 0 0 16px rgb(85 221 244 / 34%)",
      "medal-ring": "none",
      "glass-highlight": "inset 0 0.5px 0 rgb(255 255 255 / 0.1), inset 0 0 0 0.5px rgb(255 255 255 / 0.035)",
      "glass-shadow": "0 8px 32px rgb(0 0 0 / 0.4), 0 1px 3px rgb(0 0 0 / 0.3)",
      "glass-shadow-lg": "0 24px 64px rgb(0 0 0 / 0.55), 0 4px 12px rgb(0 0 0 / 0.35)",
      "glass-blur": "none",
      "card-shadow": "inset 0 1px rgb(190 244 255 / 11%), 0 0 0 1px rgb(110 208 236 / 15%)",
      "theme-shadow": "inset 0 1px rgb(190 244 255 / 11%), 0 0 0 1px rgb(110 208 236 / 15%)",
      "theme-ambient": "none",
      "surface-card": "linear-gradient(180deg, rgb(40 124 160 / 27%), transparent) 0 0 / 100% 72px no-repeat, rgb(7 33 55 / 84%)"
    },
    "components": {
      "list-title-color": "#9fe6f2",
      "tab-indicator": "radial-gradient(closest-side, rgb(143 233 255 / 30%), rgb(64 190 240 / 12%) 55%, transparent)",
      "nav-indicator": "#40bef029",
      "logo-radius": "48% 52% 46% 54% / 55% 44% 56% 45%",
      "logo-fill": "#8fe9ff",
      "logo-ink": "#04243a",
      "logo-shadow": "none",
      "heading-font": "domitian",
      "heading-weight": "700",
      "heading-tracking": ".005em",
      "panel-edge": "#97e6f521",
      "panel-fill": "linear-gradient(180deg, rgb(40 124 160 / 27%), transparent) 0 0 / 100% 72px no-repeat, rgb(7 33 55 / 84%)",
      "panel-shadow": "inset 0 1px rgb(190 244 255 / 11%), 0 0 0 1px rgb(110 208 236 / 15%)",
      "topbar-fill": "#030a16",
      "topbar-blur": "none",
      "topbar-shadow": "inset 0 -1px 0 rgb(151 230 245 / 10%)",
      "tab-active-ink": "#e6fbff"
    },
    "paints": {
      "button-fill": {
        "color": "#62d0f7",
        "layers": [
          {
            "type": "radial",
            "repeating": false,
            "shape": "ellipse",
            "size": [
              "72%",
              "130%"
            ],
            "at": [
              "50%",
              "36%"
            ],
            "stops": [
              {
                "color": "#c2f2ff",
                "positions": []
              },
              {
                "color": "#62d0f7",
                "positions": [
                  "46%"
                ]
              },
              {
                "color": "#2b9fe2",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-1": {
        "color": null,
        "layers": [
          {
            "type": "radial",
            "repeating": false,
            "shape": "circle",
            "size": [
              "farthest-corner"
            ],
            "at": [
              "34%",
              "26%"
            ],
            "stops": [
              {
                "color": "#ffffff",
                "positions": []
              },
              {
                "color": "#bff7ff",
                "positions": [
                  "30%"
                ]
              },
              {
                "color": "#4cc4de",
                "positions": [
                  "68%"
                ]
              },
              {
                "color": "#1a6f90",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-2": {
        "color": null,
        "layers": [
          {
            "type": "radial",
            "repeating": false,
            "shape": "circle",
            "size": [
              "farthest-corner"
            ],
            "at": [
              "34%",
              "26%"
            ],
            "stops": [
              {
                "color": "#eef5ff",
                "positions": []
              },
              {
                "color": "#a5c0ee",
                "positions": [
                  "46%"
                ]
              },
              {
                "color": "#5f7bb5",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-3": {
        "color": null,
        "layers": [
          {
            "type": "radial",
            "repeating": false,
            "shape": "circle",
            "size": [
              "farthest-corner"
            ],
            "at": [
              "34%",
              "26%"
            ],
            "stops": [
              {
                "color": "#e6e2ff",
                "positions": []
              },
              {
                "color": "#a397ea",
                "positions": [
                  "46%"
                ]
              },
              {
                "color": "#5c50a8",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "surface-card": {
        "color": "#072137d6",
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 180,
            "stops": [
              {
                "color": "#287ca045",
                "positions": []
              },
              {
                "color": "#00000000",
                "positions": []
              }
            ],
            "placement": {
              "position": [
                "0",
                "0"
              ],
              "size": [
                "100%",
                "72px"
              ],
              "repeat": "no-repeat"
            }
          }
        ]
      },
      "tab-indicator": {
        "color": null,
        "layers": [
          {
            "type": "radial",
            "repeating": false,
            "shape": "ellipse",
            "size": [
              "closest-side"
            ],
            "at": [
              "50%",
              "50%"
            ],
            "stops": [
              {
                "color": "#8fe9ff4d",
                "positions": []
              },
              {
                "color": "#40bef01f",
                "positions": [
                  "55%"
                ]
              },
              {
                "color": "#00000000",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "panel-fill": {
        "color": "#072137d6",
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 180,
            "stops": [
              {
                "color": "#287ca045",
                "positions": []
              },
              {
                "color": "#00000000",
                "positions": []
              }
            ],
            "placement": {
              "position": [
                "0",
                "0"
              ],
              "size": [
                "100%",
                "72px"
              ],
              "repeat": "no-repeat"
            }
          }
        ]
      }
    },
    "buttons": {
      "pressDepth": null,
      "filled": {
        "shadow": "inset 0 1px 1px rgb(255 255 255 / 80%), 0 0 0 1px rgb(120 225 250 / 35%), 0 0 18px rgb(56 182 240 / 48%)",
        "pressShadow": null
      },
      "gray": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 1px 1px rgb(190 244 255 / 24%), 0 0 0 1px rgb(120 225 250 / 12%)",
        "pressShadow": null
      },
      "tinted": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 1px 1px rgb(190 244 255 / 24%), 0 0 0 1px rgb(120 225 250 / 12%)",
        "pressShadow": null
      },
      "destructive": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 1px 1px rgb(190 244 255 / 24%), 0 0 0 1px rgb(120 225 250 / 12%)",
        "pressShadow": null
      }
    },
    "pattern": {
      "image": null,
      "size": "cover",
      "opacity": 1
    },
    "sections": null,
    "scene": "luminous-grove"
  },
  "cosmic-campfire": {
    "scheme": "dark",
    "fonts": {
      "body": "geist",
      "display": "nunito",
      "mono": "geist-mono"
    },
    "displayTracking": "-0.01em",
    "colors": {
      "bg": "#010205",
      "bg-2": "#161517",
      "bg-3": "#1f2023",
      "bg-raised": "#191a1d",
      "label": "#f3ead9",
      "accent": "#efa15a",
      "accent-fg": "#1c1007",
      "accent-text": "#f5c48d",
      "red": "#ff453a",
      "orange": "#ff9f0a",
      "yellow": "#ffd60a",
      "green": "#30d158",
      "mint": "#63e6e2",
      "teal": "#40c8e0",
      "blue": "#0a84ff",
      "indigo": "#5e5ce6",
      "purple": "#bf5af2",
      "pink": "#ff375f",
      "gray": "#8e8e93",
      "red-solid": "#d92d20",
      "scrim": "#0000008c",
      "medal-1-ink": "#fff8e8",
      "medal-2-ink": "#f4fffb",
      "medal-3-ink": "#fbfff0",
      "label-2": "#f3ead9b3",
      "label-3": "#f3ead999",
      "label-4": "#f3ead96b",
      "fill": "#f3ead92b",
      "fill-2": "#f3ead921",
      "fill-3": "#f3ead917",
      "fill-4": "#f3ead90f",
      "separator": "#e0bb8a21",
      "accent-solid": "#efa15a",
      "accent-soft": "#efa15a2e",
      "sheet": "#010205",
      "bubble-mine": "#4e3928",
      "button-ink": "#231105",
      "medal-rest": "#222122db",
      "medal-rest-ink": "#f5c48d",
      "glass-bg": "#191a1d",
      "glass-bg-strong": "#191a1d",
      "glass-edge": "#f3ead917",
      "rating-star": "#ffd60a"
    },
    "radii": {
      "control": 10,
      "card": 16,
      "sheet": 24,
      "button": 999,
      "field": 999,
      "large": null
    },
    "surfaces": {
      "button-fill": "linear-gradient(180deg, #f9bd7c, #eb9650 48%, #d4732f) #eb9650",
      "button-shadow": "inset 0 1px rgb(255 238 210 / 60%), inset 0 -8px 12px -8px rgb(255 214 120 / 55%), 0 4px 18px rgb(226 112 38 / 30%)",
      "button-soft-shadow": "inset 0 1px rgb(255 231 197 / 16%), inset 0 -8px 12px -8px rgb(226 112 38 / 26%)",
      "choice-shadow": "inset 0 0 0 1px rgb(228 188 136 / 12%)",
      "choice-on-edge": "1px",
      "medal-1": "radial-gradient(circle at 22% 14%, #ffd79a, #cf6a28 11%, #94401c 27%, #5e2116 66%, #1d0a0a)",
      "medal-2": "radial-gradient(circle at 22% 14%, #c4f5e2, #2b9090 11%, #0f5a6c 27%, #0b3a52 66%, #061a2b)",
      "medal-3": "radial-gradient(circle at 22% 14%, #d5e8a0, #56884e 11%, #30593c 27%, #22484a 66%, #0d2230)",
      "medal-radius": "999px",
      "medal-shadow": "inset -5px -6px 10px rgb(0 0 0 / 42%)",
      "medal-ring": "1px solid rgb(190 220 222 / 26%)",
      "glass-highlight": "inset 0 0.5px 0 rgb(255 255 255 / 0.1), inset 0 0 0 0.5px rgb(255 255 255 / 0.035)",
      "glass-shadow": "0 8px 32px rgb(0 0 0 / 0.4), 0 1px 3px rgb(0 0 0 / 0.3)",
      "glass-shadow-lg": "0 24px 64px rgb(0 0 0 / 0.55), 0 4px 12px rgb(0 0 0 / 0.35)",
      "glass-blur": "none",
      "card-shadow": "inset 0 -1px rgb(255 168 92 / 34%), 0 0 0 1px rgb(224 187 138 / 9%)",
      "theme-shadow": "inset 0 -1px rgb(255 168 92 / 34%), 0 0 0 1px rgb(224 187 138 / 9%)",
      "theme-ambient": "none",
      "surface-card": "linear-gradient(0deg, rgb(255 138 54 / 17%), rgb(226 104 34 / 5%) 55%, transparent) 0 100% / 100% 72px no-repeat, rgb(25 24 27 / 86%)"
    },
    "components": {
      "list-title-color": "#a9dbe0",
      "tab-indicator": "#efa15a33",
      "nav-indicator": "#efa15a29",
      "logo-radius": "50% 48% 46% 52%",
      "logo-fill": "#efa15a",
      "logo-ink": "#1c1007",
      "logo-shadow": "none",
      "heading-font": "nunito",
      "heading-tracking": "-.025em",
      "title-shadow": "0 2px 18px rgb(0 0 0 / 55%)",
      "caps-font": "geist-mono",
      "panel-edge": "#e4bc882b",
      "panel-fill": "linear-gradient(0deg, rgb(255 138 54 / 17%), rgb(226 104 34 / 5%) 55%, transparent) 0 100% / 100% 72px no-repeat, rgb(25 24 27 / 86%)",
      "panel-shadow": "inset 0 -1px rgb(255 168 92 / 34%), 0 0 0 1px rgb(224 187 138 / 9%)",
      "topbar-fill": "#010205",
      "topbar-blur": "none",
      "list-title-font": "geist-mono",
      "tabbar-border": "1px solid rgb(214 160 96 / 22%)",
      "tabbar-fill": "#1c130c",
      "tabbar-shadow": "0 10px 28px rgb(0 0 0 / 55%)",
      "tab-active-ink": "#ffd6a0",
      "focus-style": "dashed",
      "focus-color": "#76c8d1"
    },
    "paints": {
      "button-fill": {
        "color": "#eb9650",
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 180,
            "stops": [
              {
                "color": "#f9bd7c",
                "positions": []
              },
              {
                "color": "#eb9650",
                "positions": [
                  "48%"
                ]
              },
              {
                "color": "#d4732f",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-1": {
        "color": null,
        "layers": [
          {
            "type": "radial",
            "repeating": false,
            "shape": "circle",
            "size": [
              "farthest-corner"
            ],
            "at": [
              "22%",
              "14%"
            ],
            "stops": [
              {
                "color": "#ffd79a",
                "positions": []
              },
              {
                "color": "#cf6a28",
                "positions": [
                  "11%"
                ]
              },
              {
                "color": "#94401c",
                "positions": [
                  "27%"
                ]
              },
              {
                "color": "#5e2116",
                "positions": [
                  "66%"
                ]
              },
              {
                "color": "#1d0a0a",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-2": {
        "color": null,
        "layers": [
          {
            "type": "radial",
            "repeating": false,
            "shape": "circle",
            "size": [
              "farthest-corner"
            ],
            "at": [
              "22%",
              "14%"
            ],
            "stops": [
              {
                "color": "#c4f5e2",
                "positions": []
              },
              {
                "color": "#2b9090",
                "positions": [
                  "11%"
                ]
              },
              {
                "color": "#0f5a6c",
                "positions": [
                  "27%"
                ]
              },
              {
                "color": "#0b3a52",
                "positions": [
                  "66%"
                ]
              },
              {
                "color": "#061a2b",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "medal-3": {
        "color": null,
        "layers": [
          {
            "type": "radial",
            "repeating": false,
            "shape": "circle",
            "size": [
              "farthest-corner"
            ],
            "at": [
              "22%",
              "14%"
            ],
            "stops": [
              {
                "color": "#d5e8a0",
                "positions": []
              },
              {
                "color": "#56884e",
                "positions": [
                  "11%"
                ]
              },
              {
                "color": "#30593c",
                "positions": [
                  "27%"
                ]
              },
              {
                "color": "#22484a",
                "positions": [
                  "66%"
                ]
              },
              {
                "color": "#0d2230",
                "positions": []
              }
            ],
            "placement": null
          }
        ]
      },
      "surface-card": {
        "color": "#19181bdb",
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 0,
            "stops": [
              {
                "color": "#ff8a362b",
                "positions": []
              },
              {
                "color": "#e268220d",
                "positions": [
                  "55%"
                ]
              },
              {
                "color": "#00000000",
                "positions": []
              }
            ],
            "placement": {
              "position": [
                "0",
                "100%"
              ],
              "size": [
                "100%",
                "72px"
              ],
              "repeat": "no-repeat"
            }
          }
        ]
      },
      "panel-fill": {
        "color": "#19181bdb",
        "layers": [
          {
            "type": "linear",
            "repeating": false,
            "angle": 0,
            "stops": [
              {
                "color": "#ff8a362b",
                "positions": []
              },
              {
                "color": "#e268220d",
                "positions": [
                  "55%"
                ]
              },
              {
                "color": "#00000000",
                "positions": []
              }
            ],
            "placement": {
              "position": [
                "0",
                "100%"
              ],
              "size": [
                "100%",
                "72px"
              ],
              "repeat": "no-repeat"
            }
          }
        ]
      }
    },
    "buttons": {
      "pressDepth": null,
      "filled": {
        "shadow": "inset 0 1px rgb(255 238 210 / 60%), inset 0 -8px 12px -8px rgb(255 214 120 / 55%), 0 4px 18px rgb(226 112 38 / 30%)",
        "pressShadow": null
      },
      "gray": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 1px rgb(255 231 197 / 16%), inset 0 -8px 12px -8px rgb(226 112 38 / 26%)",
        "pressShadow": null
      },
      "tinted": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 1px rgb(255 231 197 / 16%), inset 0 -8px 12px -8px rgb(226 112 38 / 26%)",
        "pressShadow": null
      },
      "destructive": {
        "paint": null,
        "fill": null,
        "ink": null,
        "shadow": "inset 0 1px rgb(255 231 197 / 16%), inset 0 -8px 12px -8px rgb(226 112 38 / 26%)",
        "pressShadow": null
      }
    },
    "pattern": {
      "image": null,
      "size": "auto",
      "opacity": 0
    },
    "sections": null,
    "scene": "cosmic-campfire"
  }
} as const;

export type GeneratedThemeShape = (typeof themeShapes)[GeneratedThemeId];
