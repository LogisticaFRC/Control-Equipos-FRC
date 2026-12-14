// =====================================================================
// FILTROS · Componente (referencia cruzada, comparativo de precios, alta/edición)
// =====================================================================
import template from './filtros.template.js';
import { comunes } from '../../core/comunes.js';
import { dbFiltros } from '../../core/store.js';
import * as S from './filtros.service.js';
import * as M from './filtros-mant.js';
import { FiltrosCriticos } from './filtros-criticos.js';   // 2026-12-14: filtros de equipos 12–24 h/día   // filtros por mantención 250/500/1000 + aceites compatibles (2026-12-02)
const { onMounted } = Vue;

export default {
  name: 'FiltrosView',
  template,
  components: { AceitesModelo: M.AceitesModelo, FiltrosCriticos },
  setup() {
    onMounted(() => M.cargarConfigCostos());
    return { ...comunes(), ...S, dbFiltros, TIPOS_MANT: M.TIPOS_MANT, ETIQ_MANT: M.ETIQ_MANT, ESTILO_MANT: M.ESTILO_MANT, mantDelModelo: M.mantDelModelo, vaEnMant: M.vaEnMant, unidadesMant: M.unidadesMant, cambiarCantidad: M.cambiarCantidad, alternarMant: M.alternarMant, opcionesPrecio: M.opcionesPrecio, valorElegido: M.valorElegido, elegirProveedor: M.elegirProveedor, exportarPDFModelo: M.exportarPDFModelo, generandoPDF: M.generandoPDF, nuevoFiltroModelo: M.nuevoFiltroModelo, formModelo: M.formModelo, guardandoModelo: M.guardandoModelo, editarModelo: M.editarModelo, guardarModelo: M.guardarModelo, modeloExiste: M.modeloExiste };
  }
};
