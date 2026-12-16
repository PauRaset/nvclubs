// Registro del alias «@/» para los tests con el runner de Node (node --test),
// sin dependencias: «@/lib/x» -> <raíz>/lib/x.js.
import { register } from 'node:module';

register('./alias-hooks.mjs', import.meta.url);
