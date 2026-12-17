// Registro del alias «@/» para los tests con el runner de Node (node --test),
// sin dependencias: «@/lib/x» -> <raíz>/lib/x.js.
import { register } from 'node:module';

register('./alias-hooks.mjs', import.meta.url);

// Algunos módulos leen la URL del backend al importarse. Los tests no hacen
// ninguna petición: un valor de prueba basta (nunca la de producción).
process.env.NEXT_PUBLIC_API_BASE ||= 'http://localhost:9';
