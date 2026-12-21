// =====================================================================
// PRUEBAS (solo Admin general) · PANEL PARA TV DEL TALLER · 2026-11-30
// Pantalla grande, oscura y legible de lejos: reloj, indicadores del mes, naves con sus equipos,
// próximos a ingresar, últimos trabajos y fallas abiertas (cinta que se mueve).
// Se actualiza solo cada 60 s. Botón "Pantalla completa" para dejarlo en la TV.
// =====================================================================
import { dbEquipos, dbIntervenciones, cargarDatosDesdeSupabase } from '../../core/store.js';
import { normalizarFecha, hoyISO, mismoAfi } from '../../core/utils.js';
import * as T from '../taller/taller.service.js';
import { indicadoresReparacion } from '../programas/programas.service.js';   // 2026-12-21: KPI días en taller

const { ref, computed, onMounted, onBeforeUnmount } = Vue;
const pad = (n) => String(n).padStart(2, '0');
const fechaCorta = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}` : ''; };
const COLOR_NAVE = ['#22c55e', '#38bdf8', '#f59e0b', '#a78bfa', '#f472b6', '#2dd4bf'];

export default {
  name: 'PanelTv',
  template: /* html */ `
<div ref="raiz" class="rounded-3xl overflow-hidden text-white" style="background:#0b1410;min-height:80vh;font-family:Inter,Arial,sans-serif" data-tv>
  <!-- Encabezado -->
  <div class="flex items-center gap-5 px-8 py-5" style="background:linear-gradient(90deg,#0e1a14,#13261c)">
    <img src="plantillas/img/logo-frc-neon.png" alt="FRC" style="height:56px" onerror="this.style.display='none'">
    <div class="flex-1">
      <p class="text-[13px] font-black tracking-[0.3em]" style="color:#4ade80">TALLER FRC · PANEL EN VIVO</p>
      <p class="text-3xl font-black leading-tight">{{ programaNombre }}</p>
    </div>
    <div class="text-right">
      <p class="font-mono font-black leading-none" style="font-size:56px">{{ hora }}</p>
      <p class="text-sm font-bold opacity-70 capitalize">{{ fechaLarga }}</p>
    </div>
    <button @click="pantallaCompleta" class="ml-2 w-12 h-12 rounded-xl bg-white/10 hover:bg-white/20" title="Pantalla completa"><i class="fa-solid fa-expand text-xl"></i></button>
  </div>

  <!-- Indicadores -->
  <div class="grid grid-cols-2 lg:grid-cols-5 gap-4 px-8 py-5">
    <div v-for="k in kpis" :key="k.t" class="rounded-2xl p-4" :style="{ background: k.bg, border: '1px solid ' + k.borde }">
      <p class="text-[12px] font-black uppercase tracking-wider opacity-80">{{ k.t }}</p>
      <p class="font-black leading-none mt-2" :style="{ fontSize: '46px', color: k.c }">{{ k.v }}</p>
      <p class="text-xs opacity-70 mt-1">{{ k.s }}</p>
    </div>
  </div>

  <!-- 2026-12-21: KPI del programa de reparación (días en taller, no programados, más demorado, reingresos, por nave) -->
  <div v-if="kpis2.length" class="grid grid-cols-2 lg:grid-cols-5 gap-4 px-8 pb-5">
    <div v-for="k in kpis2" :key="k.t" class="rounded-2xl p-4" :style="{ background: k.bg, border: '1px solid ' + k.borde }">
      <p class="text-[12px] font-black uppercase tracking-wider opacity-80">{{ k.t }}</p>
      <p class="font-black leading-none mt-2" :style="{ fontSize: k.chico ? '30px' : '46px', color: k.c }">{{ k.v }}</p>
      <p class="text-xs opacity-70 mt-1">{{ k.s }}</p>
    </div>
  </div>

  <div class="grid grid-cols-1 xl:grid-cols-3 gap-5 px-8 pb-6">
    <!-- Naves -->
    <div class="xl:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
      <div v-for="(n, i) in naves" :key="n.nave" class="rounded-2xl p-4" style="background:#122019;border:1px solid #1f3a2b">
        <div class="flex items-center justify-between mb-3">
          <p class="text-xl font-black" :style="{ color: COLOR_NAVE[i % COLOR_NAVE.length] }"><i class="fa-solid fa-warehouse mr-2"></i>{{ n.nave }}</p>
          <span class="text-sm font-black px-3 py-1 rounded-full bg-white/10">{{ n.reps.length }} equipo(s)</span>
        </div>
        <p v-if="!n.reps.length" class="text-lg opacity-40 italic py-6 text-center">Nave libre</p>
        <div v-for="r in n.reps" :key="r.id" class="flex items-center gap-3 py-2 border-t border-white/5">
          <img :src="T.fotoDe(r.afi)" class="w-20 h-14 rounded-lg object-cover bg-white/10 shrink-0" alt="">
          <div class="flex-1 min-w-0">
            <p class="text-xl font-black leading-tight">AFI {{ r.afi }}</p>
            <p class="text-sm opacity-70 truncate">{{ tipoDe(r.afi) }}</p>
          </div>
          <div class="text-right shrink-0">
            <p class="text-2xl font-black" :style="{ color: r.dias > 10 ? '#f87171' : r.dias > 5 ? '#fbbf24' : '#4ade80' }">{{ r.dias }} d</p>
            <p class="text-[11px] opacity-60">en nave</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Columna derecha -->
    <div class="space-y-4">
      <div class="rounded-2xl p-4" style="background:#1a1a0c;border:1px solid #3d3a12">
        <p class="text-lg font-black mb-2" style="color:#facc15"><i class="fa-solid fa-hourglass-half mr-2"></i>Próximos a ingresar</p>
        <p v-if="!proximos.length" class="opacity-50 italic">Sin equipos pendientes en el programa.</p>
        <div v-for="p in proximos" :key="p.id" class="flex items-center justify-between py-1.5 border-t border-white/5">
          <span class="text-lg font-black">AFI {{ p.afi }} <span class="text-sm font-semibold opacity-60">{{ tipoDe(p.afi) }}</span></span>
          <span :class="['text-sm font-bold', T.leToca(p) ? 'text-amber-300' : 'opacity-60']">{{ T.leToca(p) ? '¡ya le toca!' : fechaCorta(p.fecha_inicio || p.fecha_programada) }}</span>
        </div>
      </div>
      <div class="rounded-2xl p-4" style="background:#0c1a22;border:1px solid #163447">
        <p class="text-lg font-black mb-2" style="color:#38bdf8"><i class="fa-solid fa-clipboard-check mr-2"></i>Últimos trabajos</p>
        <div v-for="u in ultimos" :key="u.id" class="py-1.5 border-t border-white/5">
          <p class="text-base font-black leading-tight">AFI {{ u.afi }} <span class="text-xs font-semibold opacity-50">· {{ fechaCorta(normalizarFecha(u.fecha)) }}</span></p>
          <p class="text-sm opacity-70 truncate">{{ u.causa }}{{ u.causaDetallada ? ' · ' + u.causaDetallada : '' }}</p>
        </div>
      </div>
    </div>
  </div>

  <!-- Cinta de fallas abiertas -->
  <div class="overflow-hidden whitespace-nowrap py-3" style="background:#7f1d1d">
    <div class="inline-block tv-cinta text-lg font-bold">
      <span class="mx-6"><i class="fa-solid fa-triangle-exclamation mr-2"></i>FALLAS ABIERTAS: {{ fallasAbiertas.length }}</span>
      <span v-for="f in fallasAbiertas.slice(0, 25)" :key="f.id" class="mx-6">AFI {{ f.afi }} · {{ String(f.descripcion || '').slice(0, 60) }}</span>
    </div>
  </div>
  <p class="text-center text-[11px] opacity-40 py-2">Actualizado {{ actualizado }} · se actualiza solo cada 60 s · PRUEBA (solo Admin)</p>
</div>`,
  setup() {
    const raiz = ref(null);
    const ahora = ref(new Date());
    const actualizado = ref('—');
    const hora = computed(() => `${pad(ahora.value.getHours())}:${pad(ahora.value.getMinutes())}`);
    const fechaLarga = computed(() => ahora.value.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }));
    const tipoDe = (afi) => (dbEquipos.value.find(e => mismoAfi(e.afi, afi)) || {}).tipo || '';
    const dias = (iso) => { const f = normalizarFecha(iso); if (!f) return 0; return Math.max(0, Math.round((new Date(hoyISO() + 'T12:00:00') - new Date(f + 'T12:00:00')) / 86400000)); };
    const naves = computed(() => T.NAVES.map(n => ({ nave: n, reps: T.repsEnNave(n).map(r => ({ ...r, dias: dias(r.fecha_ingreso) })) })));
    const programaNombre = computed(() => { const p = T.programaTaller.value; return p ? 'Programa ' + String(p.nombre_programa || '').toUpperCase() : 'Taller'; });
    const mes = hoyISO().slice(0, 7);
    const listosMes = computed(() => T.dbReparaciones.value.filter(r => r.estado === T.ESTADO_REP.LISTO && String(r.fecha_salida || '').slice(0, 7) === mes).length);
    const fallasAbiertas = computed(() => T.dbProblemas.value.filter(h => ['PENDIENTE', 'AGREGADO'].includes(String(h.estado || '').toUpperCase())));
    const disponibilidad = computed(() => { const eq = dbEquipos.value; if (!eq.length) return 0; return Math.round(eq.filter(e => /^SI$/i.test(String(e.disponibilidad || '').trim())).length / eq.length * 100); });
    const kpis = computed(() => [
      { t: 'En naves', v: T.equiposEnNaves.value, s: 'equipos trabajándose ahora', c: '#4ade80', bg: '#102a1b', borde: '#1f4d32' },
      { t: 'Listos este mes', v: listosMes.value, s: 'salieron reparados', c: '#38bdf8', bg: '#0c2230', borde: '#16405a' },
      { t: 'Avance programa', v: T.pctPrograma.value + '%', s: (T.resumenPrograma.value.LISTO.length) + ' de ' + T.totalPrograma.value + ' equipos', c: '#facc15', bg: '#2a260c', borde: '#4d4614' },
      { t: 'Fallas abiertas', v: fallasAbiertas.value.length, s: 'esperando reparación', c: '#f87171', bg: '#2a1010', borde: '#5a1c1c' },
      { t: 'Flota disponible', v: disponibilidad.value + '%', s: dbEquipos.value.length + ' equipos en total', c: '#a78bfa', bg: '#1b1430', borde: '#35295c' }
    ]);
    const indRep = computed(() => (T.programaTaller.value ? indicadoresReparacion(T.programaTaller.value, { dbReparaciones: T.dbReparaciones, ultimaNaveRep: T.ultimaNaveRep, repDeItem: T.repDeItem }) : null));
    const kpis2 = computed(() => {
      const i = indRep.value; if (!i) return [];
      const m = i.general.mayor;
      return [
        { t: 'Días promedio en taller', v: i.general.promDias ?? '—', s: `prog. ${i.prog.promDias ?? '—'} · no prog. ${i.noProg.promDias ?? '—'}`, c: '#fb923c', bg: '#2a1a0c', borde: '#5a3414' },
        { t: 'No programados', v: i.noProg.total, s: `${i.noProg.reparados} reparados · ${i.noProg.enTaller} en taller`, c: '#c084fc', bg: '#1f1030', borde: '#42205c' },
        { t: 'Más demorado', v: m ? 'AFI ' + m.afi : '—', s: m ? `${m.dias} días${m.abierta ? ' · sigue adentro' : ''}` : '', c: '#f87171', bg: '#2a1010', borde: '#5a1c1c', chico: true },
        { t: 'Reingresos', v: i.general.reingresos.length, s: i.general.reingresos.map(x => x.afi + '×' + x.n).join(' · ') || 'ninguno', c: '#2dd4bf', bg: '#0c2826', borde: '#14514b' },
        { t: 'Promedio por nave', v: i.porNave.map(n => n.nave.replace('NAVE ', 'N') + ': ' + n.prom).join('  ') || '—', s: 'días por salida', c: '#e2e8f0', bg: '#141c24', borde: '#2a3644', chico: true }
      ];
    });
    const proximos = computed(() => T.resumenPrograma.value.PENDIENTE.slice(0, 6));
    const ultimos = computed(() => [...dbIntervenciones.value].sort((a, b) => String(normalizarFecha(b.fecha)).localeCompare(String(normalizarFecha(a.fecha))) || (b.id - a.id)).slice(0, 7));
    const refrescar = async () => {
      try { await Promise.all([T.cargarReparaciones(), T.cargarProblemas ? T.cargarProblemas() : null, cargarDatosDesdeSupabase(['historial'])]); } catch (e) { /* sigue con lo que hay */ }
      const d = new Date(); actualizado.value = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    const pantallaCompleta = () => { const el = raiz.value; if (!document.fullscreenElement && el && el.requestFullscreen) el.requestFullscreen(); else if (document.exitFullscreen) document.exitFullscreen(); };
    let tReloj = null, tDatos = null;
    onMounted(() => { refrescar(); tReloj = setInterval(() => { ahora.value = new Date(); }, 15000); tDatos = setInterval(refrescar, 60000); });
    onBeforeUnmount(() => { clearInterval(tReloj); clearInterval(tDatos); });
    return { raiz, T, hora, fechaLarga, kpis, kpis2, naves, proximos, ultimos, fallasAbiertas, programaNombre, actualizado, tipoDe, fechaCorta, normalizarFecha, pantallaCompleta, COLOR_NAVE };
  }
};
