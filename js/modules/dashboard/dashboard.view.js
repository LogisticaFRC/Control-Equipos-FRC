// =====================================================================
// DASHBOARD · Componente (KPIs, alertas de mantención y gráficos generales)
// =====================================================================
import template from './dashboard.template.js';
import UltimosMovimientos from '../entradas/ultimos.view.js';   // últimos ingresos / salidas (2026-12-07)
import { comunes } from '../../core/comunes.js';
import { dbEquipos, dbIntervenciones, currentTab, datosVersion } from '../../core/store.js';
import { esEquipoCritico, esAnualVencida, esAnualProxima, esAlertaRoja } from '../../core/horometros.js';
import { countEstado, filtrarPorEstado } from '../inventario/inventario.service.js';
import { esEquipoOtros } from '../inventario/inventario.mapper.js';
import { rutaDe } from '../areas/areas.service.js';   // alertas por locación (2026-12-01)   // AFI OTROS no cuenta (2026-11-24)

const { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } = Vue;

export default {
  components: { UltimosMovimientos },
  name: 'DashboardView',
  template,
  setup() {
    // Instancias de Chart.js (fuera de la reactividad de Vue a propósito)
    let charts = {};
    const destruir = () => { Object.values(charts).forEach(c => c && c.destroy()); charts = {}; };

    const equiposCriticosDashboard = computed(() => dbEquipos.value.filter(esEquipoCritico)
      .sort((a, b) => Number(esAlertaRoja(b.horometros)) - Number(esAlertaRoja(a.horometros))));

    // 2026-12-01: alertas separadas por LOCACIÓN (Áreas: empresa › área › sector › locación; si no tiene, la ubicación escrita)
    const locAlerta = ref('');            // '' = todas
    const gruposAbiertos = ref({});       // locación → abierto/cerrado
    const alertasPorLocacion = computed(() => {
      const m = new Map();
      equiposCriticosDashboard.value.forEach(eq => {
        const r = eq.locacionId != null ? rutaDe(eq.locacionId) : {};
        const k = r.locacion ? 'L' + r.locacion.id : 'U' + (String(eq.ubicacion || '').trim().toUpperCase() || 'SIN UBICACIÓN');
        if (!m.has(k)) m.set(k, { k, nombre: r.locacion ? r.locacion.nombre : (String(eq.ubicacion || '').trim() || 'Sin ubicación'), ruta: r.locacion ? [r.empresa?.nombre, r.area?.nombre, r.sector?.nombre].filter(Boolean).join(' › ') : (r.locacion === undefined && eq.empresaArriendo ? eq.empresaArriendo : ''), equipos: [] });
        m.get(k).equipos.push(eq);
      });
      // Abajo: lo de FRC (taller, bodega, empresa FRC) y lo que no tiene ubicación · arriba: Codelco y demás clientes
      const esFRC = (g) => /\bFRC\b|FAST\s*RENTAL/i.test(`${g.nombre} ${g.ruta}`) || g.k === 'USIN UBICACIÓN';
      return [...m.values()].map(g => ({ ...g, frc: esFRC(g), pasadas: g.equipos.filter(e => esAlertaRoja(e.horometros)).length }))
        .sort((a, b) => Number(a.frc) - Number(b.frc) || b.pasadas - a.pasadas || b.equipos.length - a.equipos.length || a.nombre.localeCompare(b.nombre));
    });
    const gruposVisibles = computed(() => alertasPorLocacion.value.filter(g => !locAlerta.value || g.k === locAlerta.value));
    const grupoAbierto = (g) => gruposAbiertos.value[g.k] === true;   // cerrados al entrar: se abren con un clic
    const alternarGrupo = (g) => { gruposAbiertos.value = { ...gruposAbiertos.value, [g.k]: !grupoAbierto(g) }; };

    const resumenKPIs = computed(() => [
      { Metrica: "Total Flota", Valor: dbEquipos.value.filter(e => !esEquipoOtros(e)).length },
      { Metrica: "Trabajando / Operativo", Valor: countEstado('Operativo') },
      { Metrica: "Disponible", Valor: countEstado('Disponible') },
      { Metrica: "En Traslado", Valor: countEstado('En Traslado') },
      { Metrica: "En Reparación", Valor: countEstado('En Mantencion') },
      { Metrica: "Fuera de Servicio", Valor: countEstado('Fuera de Servicio') },
      { Metrica: "En Venta", Valor: countEstado('Venta') },
      { Metrica: "Equipos críticos (pasados/próximos)", Valor: equiposCriticosDashboard.value.length },
      { Metrica: "Mantención anual vencida", Valor: dbEquipos.value.filter(e => esAnualVencida(e.horometros)).length },
      { Metrica: "Mantención anual próxima (≤30 días)", Valor: dbEquipos.value.filter(e => esAnualProxima(e.horometros)).length }
    ]);

    const filtrarYIrAInventario = (estado) => { filtrarPorEstado(estado); currentTab.value = 'inventario'; };

    const renderCharts = () => nextTick(() => {
      destruir();
      try {
        const ctx1 = document.getElementById('chartEstado');
        if (ctx1) charts.estado = new Chart(ctx1, {
          type: 'doughnut',
          data: {
            labels: ['Trabajando', 'Disponibles', 'En Traslado', 'En Reparación', 'Fuera de Servicio', 'Venta'],
            datasets: [{
              data: [countEstado('Operativo'), countEstado('Disponible'), countEstado('En Traslado'), countEstado('En Mantencion'), countEstado('Fuera de Servicio'), countEstado('Venta')],
              backgroundColor: ['#10b981', '#0284c7', '#f59e0b', '#f43f5e', '#64748b', '#a855f7']
            }]
          },
          options: { responsive: true, maintainAspectRatio: false }
        });

        const ctx2 = document.getElementById('chartTiposMant');
        if (ctx2) {
          const cuenta = (txt) => dbIntervenciones.value.filter(i => String(i.tipoMant).toUpperCase().includes(txt)).length;
          charts.tipos = new Chart(ctx2, {
            type: 'bar',
            data: { labels: ['Preventiva', 'Predictiva', 'Correctiva'], datasets: [{ data: [cuenta('PREVENT'), cuenta('PREDICT'), cuenta('CORRECT')], backgroundColor: ['#2563eb', '#8b5cf6', '#dc2626'] }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
          });
        }

        const ctx3 = document.getElementById('chartCausas');
        if (ctx3) {
          const causasMap = {};
          dbIntervenciones.value.forEach(i => {
            if (i.causa && i.causa !== '-') { const c = String(i.causa).trim().toUpperCase(); causasMap[c] = (causasMap[c] || 0) + 1; }
          });
          const top = Object.entries(causasMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
          charts.causas = new Chart(ctx3, {
            type: 'bar',
            data: { labels: top.map(x => x[0]), datasets: [{ data: top.map(x => x[1]), backgroundColor: '#f59e0b' }] },
            options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
          });
        }
      } catch (error) {
        console.error("Error al renderizar los gráficos:", error);
      }
    });

    onMounted(renderCharts);
    watch(datosVersion, renderCharts);   // se redibuja solo cuando cambian los datos
    onBeforeUnmount(destruir);

    const totalFlota = computed(() => dbEquipos.value.filter(e => !esEquipoOtros(e)).length);
    return { ...comunes(), countEstado, totalFlota, equiposCriticosDashboard, locAlerta, alertasPorLocacion, gruposVisibles, grupoAbierto, alternarGrupo, resumenKPIs, filtrarYIrAInventario, renderCharts };
  }
};
