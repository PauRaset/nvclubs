// Tests de lib/minorRewards.js (premio para menores obligatorio en niveles activos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minorRewardRequiredLevels, missingRequiredMinorReward } from '@/lib/minorRewards';

test('activo sin premio para menores ni apto: falta', () => {
  assert.equal(missingRequiredMinorReward({ title: '', minorsAllowed: false }, 'active'), true);
  assert.equal(missingRequiredMinorReward({ title: '  ', minorsAllowed: false }, 'active'), true);
});

test('con premio para menores o marcado apto: no falta', () => {
  assert.equal(missingRequiredMinorReward({ title: 'Refresco', minorsAllowed: false }, 'active'), false);
  assert.equal(missingRequiredMinorReward({ title: '', minorsAllowed: true }, 'active'), false);
});

test('pausado: no se exige', () => {
  assert.equal(missingRequiredMinorReward({ title: '', minorsAllowed: false }, 'paused'), false);
});

test('niveles del 400 minor_reward_required', () => {
  const err = { status: 400, data: { error: 'invalid_minor_reward', code: 'minor_reward_required', levelNumber: 2, levelNumbers: [2, 4] } };
  assert.deepEqual(minorRewardRequiredLevels(err), [2, 4]);
  assert.deepEqual(minorRewardRequiredLevels({ data: { code: 'minor_reward_required', levelNumber: 3 } }), [3]);
  assert.deepEqual(minorRewardRequiredLevels({ data: { error: 'minor_reward_title_required' } }), []);
});
