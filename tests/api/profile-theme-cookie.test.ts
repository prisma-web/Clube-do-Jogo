import assert from 'node:assert/strict';
import test from 'node:test';
import { PROFILE_THEME_COOKIE, PROFILE_THEME_COOKIE_MAX_AGE, profileThemeCookie } from '../../apps/web/src/lib/profile-theme';

test('the profile page remembers the theme in the cookie the boot script reads', () => {
  assert.equal(profileThemeCookie('eu', 'neon'), `${PROFILE_THEME_COOKIE}=eu.neon; path=/perfil; max-age=${PROFILE_THEME_COOKIE_MAX_AGE}; samesite=lax`);
  assert.equal(profileThemeCookie('abc', null), `${PROFILE_THEME_COOKIE}=; path=/perfil; max-age=0; samesite=lax`);
});

