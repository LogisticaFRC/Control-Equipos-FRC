// =====================================================================
// FILTROS · CRÍTICOS (2026-12-14)
// Filtros de los equipos que trabajan casi todo el día (24/7): uso de 12 a 24 h/día según su horómetro
// (no se cuentan los que tienen uso "por defecto", sin datos reales). Para cada filtro:
//   consumo estimado al mes (según 250/500/1000 de Filtros y las horas del equipo), lo que piden las
//   próximas mantenciones (7 y 30 días), stock en Bodega (códigos equivalentes incluidos) y cobertura en días.
// =====================================================================
import { dbEquipos, dbBodegaStock } from '../../core/store.js';
import { formatDateForDisplay, hoyISO, sumarDiasISO } from '../../core/utils.js';
import { esVehiculo, esEquipoOtros } from '../inventario/inventario.mapper.js';
import { requeridosPorModelo, fmtPrecio } from './filtros.service.js';
import { normCodigo, claveCodigo } from './filtros.mapper.js';
import { incluyeTipo, tipoServicio, configCostos, cargarConfigCostos } from '../costos/costos.service.js';

const { ref, computed, onMounted } = Vue;

// Por cada 1000 h hay 4 mantenciones: 250, 500, 750 (= 250) y 1000
const VECES_1000 = { 250: 2, 500: 1, 1000: 1 };
const unidades1000 = (t) => (Number(t.cantidad) || 1) * Object.entries(VECES_1000).reduce((s, [mt, n]) => s + (incluyeTipo(t, mt) ? n : 0), 0);

export const FiltrosCriticos = {
  name: 'FiltrosCriticos',
  props: { puedeEditar: Boolean },
  template: /* html */ `
<div class="space-y-4" data-filtros-criticos>
  <div class="flex flex-wrap items-center gap-2 text-sm">
    <span class="font-bold text-slate-700"><i class="fa-solid fa-fire text-rose-600 mr-1"></i>Equipos que trabajan</span>
    <select v-model.number="umbral" class="border rounded-lg px-2 py-1 font-bold">
      <option :value="12">12 a 24 h/día</option><option :value="16">16 a 24 h/día</option><option :value="20">20 a 24 h/día (24/7)</option>
    </select>
    <input v-model="texto" placeholder="Buscar código, tipo, AFI…" class="border rounded-lg px-3 py-1 flex-1 min-w-[180px]">
    <button v-if="$adminGeneral" @click="exportar" :disabled="exportando || !equipos.length" class="bg-slate-700 hover:bg-slate-800 text-white font-bold px-3 py-1.5 rounded-lg text-xs disabled:opacity-50" data-exportar-criticos><i :class="['fa-solid mr-1', exportando ? 'fa-spinner fa-spin' : 'fa-file-excel']"></i>Exportar Excel</button>
    <label class="flex items-center gap-1 text-xs text-slate-600">Cobertura mínima
      <select v-model.number="diasMin" class="border rounded px-1 py-0.5"><option :value="15">15 días</option><option :value="30">30 días</option><option :value="60">60 días</option></select></label>
  </div>

  <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
    <div class="bg-rose-50 rounded-2xl border border-rose-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-rose-700">Equipos críticos</div><div class="text-2xl font-black text-rose-700">{{ equipos.length }}</div><div class="text-[10px] text-rose-600">{{ umbral }}–24 h/día</div></div>
    <div class="bg-white rounded-2xl border p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Filtros críticos</div><div class="text-2xl font-black">{{ filas.length }}</div><div class="text-[10px] text-slate-400">códigos distintos</div></div>
    <div class="bg-amber-50 rounded-2xl border border-amber-200 p-3 text-center"><div class="text-[11px] font-bold uppercase text-amber-700">Bajo cobertura</div><div class="text-2xl font-black text-amber-700">{{ filas.filter(f => f.cobertura < diasMin).length }}</div><div class="text-[10px] text-amber-600">menos de {{ diasMin }} días</div></div>
    <div class="bg-white rounded-2xl border p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Para los próx. 30 días</div><div class="text-2xl font-black">{{ fmtN(filas.reduce((s, f) => s + f.n30, 0)) }}</div><div class="text-[10px] text-slate-400">unidades</div></div>
    <div class="bg-white rounded-2xl border p-3 text-center"><div class="text-[11px] font-bold uppercase text-slate-500">Costo filtros / mes</div><div class="text-xl font-black">{{ fmtPrecio(filas.reduce((s, f) => s + f.costoMes, 0)) }}</div><div class="text-[10px] text-slate-400">al mejor precio</div></div>
  </div>

  <p v-if="sinFiltros.length" class="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-2">
    <i class="fa-solid fa-triangle-exclamation mr-1"></i><b>{{ sinFiltros.length }} equipo(s) crítico(s) sin filtros cargados en Filtros</b> (no se pueden calcular): {{ sinFiltros.map(e => 'AFI ' + e.afi + ' (' + [e.marca, e.modelo].filter(Boolean).join(' ') + ')').join(' · ') }}</p>

  <!-- FILTROS CRÍTICOS -->
  <div class="bg-white rounded-xl border overflow-x-auto">
    <table class="w-full text-xs">
      <thead class="bg-slate-800 text-white text-[10px] uppercase"><tr>
        <th class="p-2 text-left">Tipo</th><th class="p-2 text-left">Código (equivalentes)</th><th class="p-2">Marca</th><th class="p-2 text-left">Equipos críticos que lo usan</th>
        <th class="p-2">Consumo / mes</th><th class="p-2">Próx. 7 días</th><th class="p-2">Próx. 30 días</th><th class="p-2">Stock bodega</th><th class="p-2">Cobertura</th>
        <th class="p-2">Mejor proveedor</th><th class="p-2">Costo / mes</th></tr></thead>
      <tbody>
        <tr v-for="f in filasVista" :key="f.k" :class="['border-t', f.cobertura < diasMin ? 'bg-rose-50/60' : '']">
          <td class="p-2 font-bold text-slate-700">{{ f.tipo }}</td>
          <td class="p-2"><b class="font-mono">{{ f.codigo }}</b><div v-if="f.equiv.length > 1" class="text-[10px] text-violet-700">equiv.: {{ f.equiv.filter(c => c !== f.codigo).join(', ') }}</div></td>
          <td class="p-2 text-center">{{ f.marca || '-' }}</td>
          <td class="p-2"><span v-for="e in f.equipos" :key="e.afi" class="inline-block mr-1 mb-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono font-bold text-[10px]" :title="e.tipo + ' · ' + e.rate + ' h/día'">{{ e.afi }}</span></td>
          <td class="p-2 text-center font-bold">{{ fmtN(f.mes, 1) }}</td>
          <td class="p-2 text-center" :class="f.n7 ? 'font-black text-rose-700' : 'text-slate-300'">{{ f.n7 || '—' }}</td>
          <td class="p-2 text-center font-bold">{{ f.n30 || '—' }}</td>
          <td class="p-2 text-center font-black" :class="f.stock ? 'text-slate-800' : 'text-rose-600'">{{ f.stock }}</td>
          <td class="p-2 text-center"><span :class="['px-2 py-0.5 rounded font-black', f.cobertura < 15 ? 'bg-rose-600 text-white' : f.cobertura < diasMin ? 'bg-amber-300 text-amber-900' : 'bg-emerald-100 text-emerald-800']">{{ f.cobertura >= 999 ? '—' : f.cobertura + ' días' }}</span></td>
          <td class="p-2 text-center">{{ f.proveedor || '-' }}<div v-if="f.precio" class="text-[10px] text-slate-500">{{ fmtPrecio(f.precio) }} c/u</div></td>
          <td class="p-2 text-center font-bold">{{ fmtPrecio(f.costoMes) }}</td>
        </tr>
        <tr v-if="!filasVista.length"><td colspan="11" class="p-6 text-center text-slate-400">No hay equipos que trabajen {{ umbral }}–24 h/día con filtros cargados.</td></tr>
      </tbody>
    </table>
  </div>
  <p class="text-[10px] text-slate-500">Consumo / mes = horas de uso del equipo en 30 días ÷ 1000 × (2 mant. 250 + 1 de 500 + 1 de 1000) según en qué mantención va cada filtro (módulo Filtros) × cantidad. Próx. 7 / 30 días = filtros de las mantenciones que caen en ese plazo según el horómetro. Cobertura = stock de Bodega (con códigos equivalentes) ÷ consumo diario. Solo equipos con uso real medido (no "por defecto").</p>

  <!-- EQUIPOS CRÍTICOS -->
  <div class="bg-white rounded-xl border overflow-x-auto">
    <div class="px-3 py-2 bg-rose-50 border-b font-bold text-rose-900 text-sm"><i class="fa-solid fa-clock mr-1"></i>Equipos que trabajan {{ umbral }}–24 h/día ({{ equipos.length }})</div>
    <table class="w-full text-xs">
      <thead class="bg-slate-100 text-slate-600 text-[10px] uppercase"><tr><th class="p-2">AFI</th><th class="p-2 text-left">Equipo</th><th class="p-2">Uso</th><th class="p-2">Horómetro aprox.</th><th class="p-2">Próx. mantención</th><th class="p-2">Filtros</th></tr></thead>
      <tbody>
        <tr v-for="e in equipos" :key="e.afi" class="border-t">
          <td class="p-2 text-center font-black">{{ e.afi }}</td>
          <td class="p-2"><b>{{ e.tipo }}</b><div class="text-slate-500">{{ [e.marca, e.modelo].filter(Boolean).join(' ') }}</div></td>
          <td class="p-2 text-center"><span class="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-black">{{ e.rate }} h/día</span></td>
          <td class="p-2 text-center font-mono">{{ fmtN(e.hAprox) }} h</td>
          <td class="p-2 text-center"><b>{{ e.proxTipo }} h</b> · {{ e.proxFecha }}<div :class="e.dias <= 7 ? 'text-rose-600 font-bold' : 'text-slate-400'">{{ e.dias <= 0 ? 'vencida' : 'en ' + e.dias + ' días' }}</div></td>
          <td class="p-2 text-center">{{ e.nTipos ? e.nTipos + ' tipos' : '' }}<span v-if="!e.nTipos" class="text-amber-600 font-bold">sin filtros cargados</span></td>
        </tr>
      </tbody>
    </table>
  </div>
</div>`,
  setup() {
    onMounted(() => cargarConfigCostos());
    const umbral = ref(12), texto = ref(''), diasMin = ref(30);
    const fmtN = (v, d = 0) => (v == null ? '—' : Number(v).toLocaleString('es-CL', { maximumFractionDigits: d, minimumFractionDigits: 0 }));

    const equipos = computed(() => {
      void configCostos.value;
      return dbEquipos.value
        .filter(e => !esVehiculo(e) && !esEquipoOtros(e) && e.horometros && e.horometros.metodoCalculo !== 'POR DEFECTO' && Number(e.horometros.rateHrsDia) >= umbral.value)
        .map(e => {
          const h = e.horometros, rate = Math.round(Number(h.rateHrsDia) * 10) / 10;
          const tipos = requeridosPorModelo(e.marca, e.modelo);
          const faltan = Number(h.horasFaltantes) || 0;
          const dias = rate > 0 ? Math.ceil(faltan / rate) : 999;
          return { afi: e.afi, tipo: e.tipo || '', marca: e.marca || '', modelo: e.modelo || '', rate, hAprox: Number(h.hAprox) || 0, hTarget: Number(h.hTarget) || 0,
            frecuencia: Number(e.frecuenciaMantencion) || 250, tipos, nTipos: tipos.length, dias,
            proxTipo: tipoServicio(Math.round((Number(h.hTarget) || 0) / 250) * 250), proxFecha: h.fechaEstimada && h.fechaEstimada !== '-' ? formatDateForDisplay(h.fechaEstimada) : '-' };
        })
        .sort((a, b) => b.rate - a.rate || String(a.afi).localeCompare(String(b.afi), 'es', { numeric: true }));
    });
    const sinFiltros = computed(() => equipos.value.filter(e => !e.nTipos));

    /** Tipos de mantención que caen en los próximos `diasPlazo` días para un equipo. */
    const mantsEnPlazo = (e, diasPlazo) => {
      const out = [];
      if (!(e.rate > 0)) return out;
      for (let x = e.hTarget, n = 0; n < 60; x += e.frecuencia, n++) {
        const d = Math.ceil((x - e.hAprox) / e.rate);
        if (d > diasPlazo) break;
        out.push(tipoServicio(Math.round(x / 250) * 250));
      }
      return out;
    };

    const detalle = [];   // una fila por equipo × filtro (para el Excel)
    const filas = computed(() => {
      void configCostos.value;
      const stockDe = (codigos) => { const ks = new Set(codigos.map(claveCodigo)); return dbBodegaStock.value.filter(s => ks.has(claveCodigo(s.codigo))).reduce((t, s) => t + (Number(s.cantidad) || 0), 0); };
      const m = new Map(); detalle.length = 0;
      equipos.value.forEach(e => {
        const m7 = mantsEnPlazo(e, 7), m30 = mantsEnPlazo(e, 30);
        e.tipos.forEach(t => {
          const cod = (t.mejor && t.mejor.codigo) || (t.filas[0] && t.filas[0].codigo) || '';
          if (!cod) return;
          const equiv = [...new Set(t.filas.map(r => normCodigo(r.codigo)))];
          const k = t.tipo + '|' + claveCodigo(cod);
          if (!m.has(k)) m.set(k, { k, tipo: t.tipo, codigo: cod, marca: (t.mejor && t.mejor.marca) || '', equiv, equipos: [], mes: 0, n7: 0, n30: 0,
            proveedor: (t.mejor && t.mejor.proveedor) || '', precio: (t.mejor && t.mejor.precio) || 0 });
          const f = m.get(k);
          equiv.forEach(c => { if (!f.equiv.includes(c)) f.equiv.push(c); });
          if (!f.equipos.some(x => x.afi === e.afi)) f.equipos.push({ afi: e.afi, tipo: e.tipo, rate: e.rate });
          const cant = Number(t.cantidad) || 1;
          const mesE = unidades1000(t) * (e.rate * 30) / 1000, n7E = m7.filter(mt => incluyeTipo(t, mt)).length * cant, n30E = m30.filter(mt => incluyeTipo(t, mt)).length * cant;
          f.mes += mesE; f.n7 += n7E; f.n30 += n30E;
          detalle.push({ e, k, tipo: t.tipo, codigo: cod, equiv, marcaFiltro: (t.mejor && t.mejor.marca) || '', cant,
            va: ['250', '500', '1000'].filter(mt => incluyeTipo(t, mt)).join(' / ') || '-', mes: mesE, n7: n7E, n30: n30E,
            proveedor: (t.mejor && t.mejor.proveedor) || '', precio: (t.mejor && t.mejor.precio) || 0 });
        });
      });
      return [...m.values()].map(f => {
        const stock = stockDe(f.equiv), diario = f.mes / 30;
        return { ...f, mes: Math.round(f.mes * 10) / 10, stock, cobertura: diario > 0 ? Math.floor(stock / diario) : 999, costoMes: Math.round(f.mes * (f.precio || 0)) };
      }).sort((a, b) => a.cobertura - b.cobertura || b.mes - a.mes);
    });
    const filasVista = computed(() => {
      const q = texto.value.trim().toUpperCase();
      return !q ? filas.value : filas.value.filter(f => [f.tipo, f.codigo, f.marca, f.proveedor, ...f.equiv, ...f.equipos.map(e => e.afi)].join(' ').toUpperCase().includes(q));
    });
    // ---------- EXCEL (Admin general): separado POR EQUIPO con marca/modelo y filtros equivalentes ----------
    const exportando = ref(false);
    const exportar = async () => {
      if (exportando.value) return;
      exportando.value = true;
      try {
        const X = await import('../../core/excel.js');
        const porK = new Map(filas.value.map(f => [f.k, f]));
        const PESOS = '"$"#,##0', SEP = '__EQ__';
        const sub = `Equipos que trabajan ${umbral.value} a 24 h/día · ${equipos.value.length} equipos · ${filas.value.length} filtros críticos`;
        const { wb, logo } = await X.nuevoLibro();
        // 1) POR EQUIPO
        const rows = [];
        equipos.value.forEach(e => {
          const mios = detalle.filter(d => d.e.afi === e.afi);
          rows.push([SEP, `AFI ${e.afi} · ${e.tipo} · ${[e.marca, e.modelo].filter(Boolean).join(' ') || 'sin marca/modelo'} · ${e.rate} h/día · próx. mantención ${e.proxTipo} h el ${e.proxFecha}${e.dias <= 0 ? ' (vencida)' : ' (en ' + e.dias + ' días)'}${mios.length ? '' : ' · SIN FILTROS CARGADOS'}`]);
          mios.forEach(d => {
            const g = porK.get(d.k) || {};
            rows.push([`AFI ${e.afi}`, e.tipo, e.marca || '-', e.modelo || '-', e.rate, d.tipo, d.codigo, d.equiv.filter(c => c !== d.codigo).join(', ') || '-', d.marcaFiltro || '-',
              d.cant, d.va, Math.round(d.mes * 10) / 10, d.n7 || 0, d.n30 || 0, g.stock ?? 0, g.cobertura >= 999 ? '-' : g.cobertura, d.proveedor || '-', d.precio || '-', Math.round(d.mes * (d.precio || 0))]);
          });
        });
        const cols = [{ t: 'AFI', w: 10, bold: true }, { t: 'EQUIPO', w: 16 }, { t: 'MARCA EQUIPO', w: 14 }, { t: 'MODELO EQUIPO', w: 14 }, { t: 'USO h/día', w: 8 },
          { t: 'TIPO FILTRO', w: 20, bold: true }, { t: 'CÓDIGO', w: 15, bold: true }, { t: 'FILTROS EQUIVALENTES', w: 26 }, { t: 'MARCA FILTRO', w: 12 },
          { t: 'CANT.', w: 6 }, { t: 'VA EN MANT.', w: 17 }, { t: 'CONSUMO / MES', w: 10 }, { t: 'PRÓX. 7 DÍAS', w: 9 }, { t: 'PRÓX. 30 DÍAS', w: 9 },
          { t: 'STOCK BODEGA', w: 9, bold: true }, { t: 'COBERTURA (días)', w: 10, bold: true }, { t: 'MEJOR PROVEEDOR', w: 16 }, { t: 'PRECIO', w: 11, fmt: PESOS }, { t: 'COSTO / MES', w: 11, fmt: PESOS }];
        const ws = X.hojaTabla(wb, logo, { nombre: 'Por equipo', titulo: 'FILTROS CRÍTICOS POR EQUIPO', subtitulo: sub, columnas: cols, filas: rows,
          estiloFila: (v) => (v[0] === SEP ? { fill: 'FF312E81', font: { bold: true, color: { argb: 'FFFFFFFF' } } }
            : typeof v[15] === 'number' && v[15] < 15 ? { fill: 'FFFFE4E6' } : typeof v[15] === 'number' && v[15] < diasMin.value ? { fill: 'FFFEF3C7' } : null) });
        rows.forEach((v, i) => { if (v[0] !== SEP) return; const r = 7 + i; ws.mergeCells(r, 1, r, cols.length); const c = ws.getCell(r, 1); c.value = v[1]; c.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 }; ws.getRow(r).height = 20; });
        // 2) RESUMEN POR FILTRO
        X.hojaTabla(wb, logo, { nombre: 'Resumen por filtro', titulo: 'FILTROS CRÍTICOS · RESUMEN POR FILTRO', subtitulo: sub,
          columnas: [{ t: 'TIPO FILTRO', w: 20, bold: true }, { t: 'CÓDIGO', w: 15, bold: true }, { t: 'FILTROS EQUIVALENTES', w: 26 }, { t: 'MARCA', w: 12 },
            { t: 'EQUIPOS QUE LO USAN', w: 34, al: 'left' }, { t: 'CONSUMO / MES', w: 10 }, { t: 'PRÓX. 7 DÍAS', w: 9 }, { t: 'PRÓX. 30 DÍAS', w: 9 }, { t: 'STOCK BODEGA', w: 9, bold: true },
            { t: 'COBERTURA (días)', w: 10, bold: true }, { t: 'MEJOR PROVEEDOR', w: 16 }, { t: 'PRECIO', w: 11, fmt: PESOS }, { t: 'COSTO / MES', w: 11, fmt: PESOS }],
          filas: filas.value.map(f => [f.tipo, f.codigo, f.equiv.filter(c => c !== f.codigo).join(', ') || '-', f.marca || '-',
            f.equipos.map(e => `AFI ${e.afi} (${e.tipo})`).join(', '), f.mes, f.n7 || 0, f.n30 || 0, f.stock, f.cobertura >= 999 ? '-' : f.cobertura, f.proveedor || '-', f.precio || '-', f.costoMes]),
          estiloFila: (v) => (typeof v[9] === 'number' && v[9] < 15 ? { fill: 'FFFFE4E6' } : typeof v[9] === 'number' && v[9] < diasMin.value ? { fill: 'FFFEF3C7' } : null),
          totales: ['TOTAL', '', '', '', '', Math.round(filas.value.reduce((s, f) => s + f.mes, 0) * 10) / 10, filas.value.reduce((s, f) => s + f.n7, 0), filas.value.reduce((s, f) => s + f.n30, 0), '', '', '', '', filas.value.reduce((s, f) => s + f.costoMes, 0)] });
        // 3) EQUIPOS CRÍTICOS
        X.hojaTabla(wb, logo, { nombre: 'Equipos', titulo: 'FILTROS CRÍTICOS · EQUIPOS QUE TRABAJAN ' + umbral.value + '–24 H/DÍA', subtitulo: sub, apaisado: false,
          columnas: [{ t: 'AFI', w: 10, bold: true }, { t: 'EQUIPO', w: 18 }, { t: 'MARCA', w: 14 }, { t: 'MODELO', w: 14 }, { t: 'USO h/día', w: 9, bold: true },
            { t: 'HORÓMETRO APROX.', w: 11, fmt: '#,##0' }, { t: 'PRÓX. MANT.', w: 9 }, { t: 'FECHA PRÓX. MANT.', w: 12 }, { t: 'DÍAS', w: 7 },
            { t: 'TIPOS DE FILTRO', w: 9 }, { t: 'UNID. / MES', w: 9 }, { t: 'COSTO FILTROS / MES', w: 12, fmt: PESOS }],
          filas: equipos.value.map(e => { const mios = detalle.filter(d => d.e.afi === e.afi);
            return [`AFI ${e.afi}`, e.tipo, e.marca || '-', e.modelo || '-', e.rate, Math.round(e.hAprox), `${e.proxTipo} h`, e.proxFecha, e.dias <= 0 ? 'vencida' : e.dias,
              mios.length || 'sin filtros', Math.round(mios.reduce((t, d) => t + d.mes, 0) * 10) / 10, Math.round(mios.reduce((t, d) => t + d.mes * (d.precio || 0), 0))]; }),
          estiloFila: (v) => (v[9] === 'sin filtros' ? { fill: 'FFFEF3C7' } : v[8] === 'vencida' || (typeof v[8] === 'number' && v[8] <= 7) ? { fill: 'FFFFE4E6' } : null) });
        await X.descargarLibro(wb, `Filtros_criticos_${hoyISO()}.xlsx`);
      } catch (err) { alert('No se pudo exportar: ' + (err && err.message ? err.message : err)); }
      finally { exportando.value = false; }
    };
    return { umbral, texto, diasMin, equipos, sinFiltros, filas, filasVista, fmtN, fmtPrecio, hoyISO, sumarDiasISO, exportar, exportando };
  }
};
