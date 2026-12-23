// =====================================================================
// INVENTARIO AFI · Componente (tarjetas de equipos + filtros)
// 2026-12-17: pestañas General · Equipos · Vehículos · Accesorios + enlace accesorio ↔ camión
// =====================================================================
import template from './inventario.template.js';
import { comunes } from '../../core/comunes.js';
import * as S from './inventario.service.js';
import { abrirRegistroEliminados } from './baja.service.js';
import { HorometroLogModal, verLogGlobal } from './horometro-log.view.js';   // 2026-11-27: historial de horómetros (Admin)
import * as AC from './accesorios.js';   // pestañas + accesorios (2026-12-17)
import { descargarDisponiblesPDF } from './disponibles-pdf.js';   // hoja comercial de disponibles (2026-12-17)

export default {
  name: 'InventarioView',
  components: { HorometroLogModal, InventarioPestanas: AC.InventarioPestanas, EnlaceAccesorios: AC.EnlaceAccesorios, MantAccesorio: AC.MantAccesorio, ConteoSecciones: AC.ConteoSecciones, DashboardInventario: AC.DashboardInventario },
  template,
  setup() {
    const generandoDisp = Vue.ref(false);
    const pdfDisponibles = async () => { generandoDisp.value = true; try { await descargarDisponiblesPDF(); } catch (e) { alert('No se pudo generar el PDF: ' + (e.message || e)); } finally { generandoDisp.value = false; } };
    const accAgregar = Vue.ref('');
    const agregarAccesorio = async () => { const e = AC.candidatosAccesorio.value.find(x => String(x.id) === String(accAgregar.value)); if (e) { await AC.marcarCategoria(e, 'ACCESORIO'); accAgregar.value = ''; } };
    return { generandoDisp, pdfDisponibles, ...comunes(), ...S, abrirRegistroEliminados, verLogGlobal, AC, vistaInv: AC.vistaInv, seccionFiltro: AC.seccionFiltro, esAccesorio: AC.esAccesorio, accAgregar, agregarAccesorio };
  }
};
