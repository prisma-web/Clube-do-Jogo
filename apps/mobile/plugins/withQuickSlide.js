// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withDangerousMod } = require('expo/config-plugins');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { mkdirSync, writeFileSync } = require('node:fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { join } = require('node:path');

const DURATION_MS = 250;
const INTERPOLATOR = '@android:interpolator/decelerate_quad';

const SLIDES = {
  rns_ios_from_right_foreground_open: ['100%', '0%'],
  rns_ios_from_right_foreground_close: ['0%', '100%'],
  rns_ios_from_right_background_open: ['0%', '-30%'],
  rns_ios_from_right_background_close: ['-30%', '0%'],
};

function slide([from, to]) {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<translate xmlns:android="http://schemas.android.com/apk/res/android"',
    `    android:duration="${DURATION_MS}"`,
    `    android:interpolator="${INTERPOLATOR}"`,
    `    android:fromXDelta="${from}"`,
    `    android:toXDelta="${to}" />`,
    '',
  ].join('\n');
}

module.exports = function withQuickSlide(config) {
  return withDangerousMod(config, [
    'android',
    (cfg) => {
      const dir = join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/anim');
      mkdirSync(dir, { recursive: true });
      for (const [name, range] of Object.entries(SLIDES)) writeFileSync(join(dir, `${name}.xml`), slide(range));
      return cfg;
    },
  ]);
};
