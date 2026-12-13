import assert from 'node:assert/strict';
import test from 'node:test';
import { BURST_LAYER, BURST_PARTICLES, particlePose, themeBurst } from './sparks';
import { themes } from './themes';

test('só a Fogueira e o Bosque soltam partículas', () => {
  assert.deepEqual(themes.filter((t) => themeBurst(t.id)).map((t) => t.id), ['luminous-grove', 'cosmic-campfire']);
});

test('o orçamento de partículas é fixo e cabe na camada', () => {
  for (const theme of themes) {
    const burst = themeBurst(theme.id);
    if (!burst) continue;
    assert.ok(burst.particles.length <= BURST_PARTICLES);
    for (const particle of burst.particles)
      for (let step = 0; step <= 20; step += 1) {
        const pose = particlePose(particle, burst.shape, burst.fall, step / 20);
        assert.ok(Math.abs(pose.x) <= BURST_LAYER / 2 && Math.abs(pose.y) <= BURST_LAYER / 2);
        assert.ok(pose.opacity >= 0 && pose.opacity <= 1);
      }
  }
});

test('a partícula começa e termina invisível', () => {
  const burst = themeBurst('cosmic-campfire')!;
  assert.equal(particlePose(burst.particles[0], burst.shape, burst.fall, 0).opacity, 0);
  assert.equal(particlePose(burst.particles[0], burst.shape, burst.fall, 1).opacity, 0);
});
