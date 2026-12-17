// Tests de lib/promotionLevels.js: lo que se envía al guardar niveles de promociones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNewLevel,
  buildMissionFromTemplate,
  levelFormFromLevel,
  levelsAfterDelete,
  levelWithStatus,
  nextFreeLevelNumber,
  normalizeLevelForEditor,
  serializeLevelForSave,
} from '@/lib/promotionLevels';

const ID1 = 'aaaaaaaaaaaaaaaaaaaa0001';
const ID2 = 'aaaaaaaaaaaaaaaaaaaa0002';
const level = {
  levelNumber: 2, order: 2, title: 'Cliente fiel', description: '', difficulty: 'hard', version: 3,
  reward: { type: 'shot', title: '', description: '', value: 2, active: true },
  status: 'active', active: true, visibleInApp: true, minorReward: null, minorsAllowed: true,
  missions: [
    { _id: ID2, missionKey: 'mk2', type: 'scan_qr', title: 'QR', description: 'Escanea', target: 1, unit: 'scans', order: 2 },
    { _id: ID1, missionKey: 'mk1', type: 'attend_event', title: 'Ven', description: '', target: 2, unit: 'events', order: 1 },
  ],
};

test('editar: conserva _id y missionKey y el orden de la lista', () => {
  const n = normalizeLevelForEditor(level);
  const form = levelFormFromLevel(n);
  const sent = serializeLevelForSave(n, { ...form, missions: [...form.missions].reverse() });
  assert.deepEqual(sent.missions.map((m) => [m._id, m.missionKey, m.order]), [[ID2, 'mk2', 1], [ID1, 'mk1', 2]]);
  assert.equal(sent.version, 3);
  assert.equal(sent.difficulty, 'hard');
});

test('editar: una misión nueva (id local) no envía _id', () => {
  const n = normalizeLevelForEditor(level);
  const form = levelFormFromLevel(n);
  const sent = serializeLevelForSave(n, { ...form, missions: [...form.missions, { id: 'mission-123', type: 'attend_event', title: 'Nueva', details: '', target: '1', unit: 'events' }] });
  assert.equal('_id' in sent.missions[2], false);
  assert.equal('missionKey' in sent.missions[2], false);
});

test('pausar/activar: el mismo nivel que el editor con solo el estado cambiado', () => {
  const sent = levelWithStatus(level, 'paused');
  const n = normalizeLevelForEditor(level);
  assert.deepEqual(sent, serializeLevelForSave(n, { ...levelFormFromLevel(n), status: 'paused' }));
  assert.equal(sent.status, 'paused');
  assert.equal(sent.active, false);
  assert.deepEqual(sent.missions.map((m) => m._id), [ID1, ID2]);
});

test('crear: primer número libre y misiones sin identificador', () => {
  assert.equal(nextFreeLevelNumber([{ levelNumber: 1 }, { levelNumber: 3 }]), 2);
  const created = buildNewLevel([{ levelNumber: 1 }], {
    title: '  ', description: ' x ', rewardForm: { type: 'shot', value: '1', title: '' },
    minorForm: { title: '', description: '', minorsAllowed: false }, status: 'active',
    missions: [buildMissionFromTemplate('Asistencia', 1)],
  });
  assert.equal(created.levelNumber, 2);
  assert.equal(created.title, 'Nivel 2');
  assert.equal(created.description, 'x');
  assert.equal(created.active, true);
  assert.equal('_id' in created.missions[0], false);
});

test('borrar: renumera el orden y conserva la identidad de las misiones', () => {
  const rest = levelsAfterDelete([{ ...level, levelNumber: 1 }, level, { ...level, levelNumber: 3, missions: [] }], 1);
  assert.deepEqual(rest.map((l) => [l.levelNumber, l.order]), [[2, 1], [3, 2]]);
  assert.deepEqual(rest[0].missions.map((m) => m._id), [ID2, ID1]);
});
