// =====================================================================
// OT · Componente (lista de Órdenes de Trabajo + editor con el formato del Excel)
// =====================================================================
import template from './ot.template.js';
import { comunes } from '../../core/comunes.js';
import * as S from './ot.service.js';
import { FORMATO_OT } from './ot.formato.js';
import { editarMantencion } from '../historial/historial.service.js';
import { cargarReparaciones, opcionesEnlaceOT, valorEnlaceOT, enlazarOT, etiquetaTallerOT, repPorId, progresoRep, ubicacionRep, faltaTablaTaller, vistaReparacion, sugerenciaEnlaceOT } from '../taller/taller.service.js';
import { currentTab } from '../../core/store.js';
import OtFallas from './ot-fallas.view.js';
import ComprasOt from '../repuestos/compras-ot.view.js';   // compras de la OT en vivo + resumen PDF (2026-12-09)   // OT Terreno (2026-11-18)

const { onMounted } = Vue;
const vistaOT = S.vistaOT;   // pestaña OT de Reparación | OT Terreno (en ot.service: el Historial la puede cambiar)

/** Escala del editor en pantalla (la impresión usa el tamaño real). */
const E = 1.8;

// Celdas agrupadas por fila (para dibujar la tabla)
const filasFormato = FORMATO_OT.rows.map((_, i) => FORMATO_OT.celdas.filter(c => c.r === i + 1));
const anchoHoja = FORMATO_OT.cols.reduce((a, b) => a + b, 0);

export default {
  name: 'OtView',
  template,
  components: { OtFallas, ComprasOt },
  setup() {
    onMounted(() => { S.cargarOT(); cargarReparaciones(); });
    const irAlTaller = () => { vistaReparacion.value = 'taller'; currentTab.value = 'progReparacion'; };
    const guardarYAvisar = async () => {
      const nueva = !S.otActual.value.id;
      // OT nueva sin programa: si su AFI está en un programa de reparación vigente, se ofrece enlazarla
      const sug = nueva && !faltaTablaTaller.value ? sugerenciaEnlaceOT(S.otActual.value) : null;
      if (sug && confirm(`El AFI ${S.otActual.value.afi} está en el programa de reparación ${sug.programa}.\n¿Asignar esta OT a ese programa (taller)?`)) {
        await enlazarOT(S.otActual.value, sug.valor);
      }
      if (await S.guardarOT()) alert(nueva ? `OT guardada con el folio N° ${S.otActual.value.folio}.` : 'OT guardada.');
    };
    return {
      ...comunes(), ...S, editarMantencion, F: FORMATO_OT, E, filasFormato, anchoHoja, guardarYAvisar,
      opcionesEnlaceOT, valorEnlaceOT, enlazarOT, etiquetaTallerOT, repPorId, progresoRep, ubicacionRep, faltaTablaTaller, irAlTaller
    };
  }
};
