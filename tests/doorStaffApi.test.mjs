// Tests del alta del equipo de puerta (lib/doorStaffApi.js): lo que se envía.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serializeNewStaff, validateNewStaff } from '@/lib/doorStaffApi.js';

test('alta: usuario y PIN vacíos no se envían; el usuario va en minúsculas', () => {
  assert.deepEqual(serializeNewStaff({ name: '  Ana López ', username: '', pin: '' }), { name: 'Ana López' });
  assert.deepEqual(serializeNewStaff({ name: 'Ana', username: 'Ana.Lopez', pin: '012345' }), { name: 'Ana', username: 'ana.lopez', pin: '012345' });
  assert.deepEqual(validateNewStaff({ name: '', username: 'a', pin: '123' }), {
    name: 'Escribe el nombre.',
    username: 'De 2 a 32 caracteres: letras, números, punto, guion o guion bajo.',
    pin: 'El PIN debe tener 6 cifras.',
  });
});
