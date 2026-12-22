// Tests de lib/coverImage.js (recorte de la portada = vista previa 16:9 cover centrada).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverCropRect, coverOutputSize } from '@/lib/coverImage';

test('foto 4:3 (4000×3000): ancho completo, se recorta arriba y abajo por igual', () => {
  assert.deepEqual(coverCropRect(4000, 3000), { sx: 0, sy: 375, sw: 4000, sh: 2250 });
});

test('foto panorámica (3000×1000): alto completo, se recortan los lados', () => {
  const r = coverCropRect(3000, 1000);
  assert.equal(r.sy, 0);
  assert.equal(r.sh, 1000);
  assert.ok(Math.abs(r.sw - 1777.78) < 0.01);
  assert.ok(Math.abs(r.sx - (3000 - r.sw) / 2) < 1e-9);
});

test('foto vertical de móvil (3024×4032): franja central 16:9', () => {
  const r = coverCropRect(3024, 4032);
  assert.equal(r.sw, 3024);
  assert.equal(r.sh, 1701);
  assert.equal(r.sy, (4032 - 1701) / 2);
});

test('ya en 16:9: sin recorte', () => {
  assert.deepEqual(coverCropRect(1920, 1080), { sx: 0, sy: 0, sw: 1920, sh: 1080 });
});

test('salida: hasta 1920 de ancho, nunca se amplía', () => {
  assert.deepEqual(coverOutputSize(4000), { width: 1920, height: 1080 });
  assert.deepEqual(coverOutputSize(1600), { width: 1600, height: 900 });
  assert.deepEqual(coverOutputSize(1024), { width: 1024, height: 576 });
});

test('sin tamaño: null', () => {
  assert.equal(coverCropRect(0, 100), null);
});
