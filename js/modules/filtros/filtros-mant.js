// =====================================================================
// FILTROS · por tipo de mantención y aceites compatibles del modelo (2026-12-02)
// Igual que el Perfil del equipo: qué filtros (y cuántos) van en la mantención 250 / 500 / 1000
// (configuración del módulo Costos) con el total de cada una, y los ACEITES que se han usado
// en ese modelo según el Historial (litros promedio por tipo de mantención).
// =====================================================================
import { supabaseClient, sb, errMsg } from '../../core/supabase.js';
import { dbFiltros } from '../../core/store.js';
import { equiposDelModelo, catalogo } from './filtros.service.js';
import { TABLA_FILTROS, normTxt } from './filtros.mapper.js';
import * as A from './aceites-modelo.js';
import { costoModelo, incluyeTipo, TIPOS_MANT, ETIQ_MANT, ESTILO_MANT, configCostos, cargarConfigCostos } from '../costos/costos.service.js';

export { TIPOS_MANT, ETIQ_MANT, ESTILO_MANT, cargarConfigCostos };

/** Costo por mantención del modelo (lee la configuración de Costos para que sea reactivo). */
export const mantDelModelo = (marca, modelo) => { void configCostos.value; return costoModelo(marca, modelo); };
export const vaEnMant = (t, mt) => { void configCostos.value; return incluyeTipo(t, mt); };

// ---------- Edición (módulo Filtros): cantidad y en qué mantención va cada tipo ----------
const SQL_MANT = 'Falta ejecutar sql/filtros_mant.sql en Supabase (columnas mant y elegido de bd_filtros).';
const idsDe = (t) => t.filas.map(r => r.appId || r.id).filter(x => x != null);
const aplicarLocal = (ids, cambios) => { const s = new Set(ids.map(String)); dbFiltros.value = dbFiltros.value.map(a => (s.has(String(a.id)) ? { ...a, ...cambios } : a)); };
/** Cambia la cantidad del tipo en ese modelo (todos sus códigos equivalentes). */
export const cambiarCantidad = async (t, valor) => {
  const n = Math.max(1, Math.round(Number(valor) || 0));
  if (n === Number(t.cantidad)) return;
  const ids = idsDe(t);
  try { await sb(supabaseClient.from(TABLA_FILTROS).update({ cantidad: n, updated_at: new Date().toISOString() }).in('id', ids)); aplicarLocal(ids, { cantidad: n }); }
  catch (e) { alert('No se pudo guardar la cantidad: ' + errMsg(e)); }
};
/** Opciones de precio del tipo: cada código × proveedor con su precio (para elegir el precio real). */
export const opcionesPrecio = (t) => t.filas.flatMap(r => Object.entries(catalogo.value.get(r.codigo)?.precios || {}).map(([prov, p]) => ({ v: r.codigo + '||' + prov, codigo: r.codigo, proveedor: prov, precio: p.precio })))
  .sort((a, b) => a.precio - b.precio);
export const valorElegido = (t) => (t.elegido ? t.elegido.codigo + '||' + t.elegido.proveedor : '');
/** Guarda el proveedor (y código) elegido para el precio real del tipo; '' = volver al más barato. */
export const elegirProveedor = async (t, v) => {
  const [codigo, proveedor] = String(v || '').split('||');
  const elegido = codigo && proveedor ? { codigo, proveedor } : null;
  const ids = idsDe(t);
  try { await sb(supabaseClient.from(TABLA_FILTROS).update({ elegido, updated_at: new Date().toISOString() }).in('id', ids)); aplicarLocal(ids, { elegido }); }
  catch (e) { alert(/elegido/i.test(errMsg(e)) ? SQL_MANT : 'No se pudo guardar: ' + errMsg(e)); }
};
/** Pone / quita el ✓ de una mantención (250 / 500 / 1000) para ese tipo en ese modelo. */
export const alternarMant = async (t, mt) => {
  const mant = {}; TIPOS_MANT.forEach(x => { mant[x] = vaEnMant(t, x); });
  mant[mt] = !mant[mt];
  const ids = idsDe(t);
  try { await sb(supabaseClient.from(TABLA_FILTROS).update({ mant, updated_at: new Date().toISOString() }).in('id', ids)); aplicarLocal(ids, { mant }); }
  catch (e) { alert(/mant/i.test(errMsg(e)) ? SQL_MANT : 'No se pudo guardar: ' + errMsg(e)); }
};
/** N° de filtros (unidades) de una mantención. */
export const unidadesMant = (por) => (por.items || []).reduce((s, t) => s + (Number(t.cantidad) || 1), 0);

const fmt$ = (n) => (Number(n) > 0 ? '$' + Math.round(Number(n)).toLocaleString('es-CL') : '-');
/** <aceites-modelo :marca :modelo :editable>: aceites del modelo con precio, ✓ por mantención y total (filtros + aceites). */
export const AceitesModelo = {
  name: 'AceitesModelo',
  props: { marca: String, modelo: String, editable: Boolean },
  setup(props) {
    const { computed, ref, onMounted } = Vue;
    onMounted(() => A.cargarAceitesModelo());
    const lista = computed(() => A.aceitesEfectivos(props.marca, props.modelo));
    const costo = computed(() => mantDelModelo(props.marca, props.modelo));
    const nuevo = ref('');
    const disponibles = computed(() => A.LISTA_ACEITES.filter(x => !lista.value.some(a => a.key === x.key)));
    const agregar = () => { A.agregarAceiteModelo(props.marca, props.modelo, nuevo.value); nuevo.value = ''; };
    const m = (fn) => (...args) => fn(props.marca, props.modelo, ...args);
    return { lista, costo, nuevo, disponibles, agregar, FORMATOS: A.FORMATOS, TIPOS_MANT, ETIQ_MANT, ESTILO_MANT, fmt$, falta: A.faltaTablaAceites, SQL: A.SQL_ACEITES,
      alternar: m(A.alternarMantAceite), litros: m(A.cambiarLitros), quitar: m(A.quitarAceiteModelo), precio: A.cambiarPrecioAceite };
  },
  template: `
  <div class="border rounded-xl overflow-hidden">
    <div class="bg-amber-50 border-b border-amber-200 px-3 py-2 flex flex-wrap items-center gap-2"><i class="fa-solid fa-oil-can text-amber-600"></i><b class="text-xs uppercase text-amber-900">Aceites del equipo</b>
      <span class="text-[10px] text-amber-800/70">· litros y precio por litro; ✓ en las mantenciones donde se cambia. Lo sin guardar viene del Historial.</span>
      <span v-if="editable && disponibles.length" class="ml-auto flex items-center gap-1"><select v-model="nuevo" class="border rounded px-1 py-0.5 text-[11px]"><option value="">+ Agregar aceite…</option><option v-for="a in disponibles" :key="a.key" :value="a.key">{{ a.nombre }}</option></select><button @click="agregar" :disabled="!nuevo" class="px-2 py-0.5 rounded bg-amber-500 text-white text-[11px] font-bold disabled:opacity-40">Agregar</button></span>
    </div>
    <p v-if="falta" class="bg-rose-50 text-rose-700 text-xs font-bold px-3 py-2">{{ SQL }}</p>
    <table class="w-full text-xs whitespace-nowrap">
      <thead class="bg-slate-100 text-slate-600 uppercase text-[9px]"><tr><th class="p-2 text-left">Aceite</th><th class="p-2 text-center">Litros</th><th class="p-2 text-center">Precio (litro / tineta / tambor)</th><th v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center" :class="ESTILO_MANT.texto[mt]">{{ ETIQ_MANT[mt] }}</th><th class="p-2 text-right">Costo</th><th class="p-2 text-left">Historial</th><th v-if="editable"></th></tr></thead>
      <tbody class="divide-y">
        <tr v-if="!lista.length"><td :colspan="editable ? 9 : 8" class="p-3 text-center text-slate-400">Sin aceites para este modelo{{ editable ? ': agrégalos arriba' : '' }}.</td></tr>
        <tr v-for="a in lista" :key="a.key" class="hover:bg-slate-50">
          <td class="p-2 font-extrabold text-slate-800">{{ a.nombre }} <span v-if="!a.guardado" class="ml-1 text-[9px] font-bold px-1 rounded bg-slate-100 text-slate-500" title="Propuesto con el Historial; al editarlo queda guardado">sugerido</span></td>
          <td class="p-2 text-center"><input v-if="editable" type="number" min="0" step="0.5" :value="a.litros" @change="litros(a, $event.target.value)" class="w-16 text-center border rounded px-1 py-0.5"><span v-else>{{ a.litros }}</span> L</td>
          <td class="p-2 text-center">
            <div v-if="editable" class="flex items-center justify-center gap-1">
              <select :value="a.formato" @change="precio(a.key, { formato: $event.target.value })" class="border rounded px-1 py-0.5 text-[11px]"><option v-for="(f, k) in FORMATOS" :key="k" :value="k">{{ f.t }}</option></select>
              <input v-if="a.formato !== 'LITRO'" type="number" min="1" :value="a.capacidad" @change="precio(a.key, { capacidad: $event.target.value })" class="w-14 text-center border rounded px-1 py-0.5" title="Litros por envase"><span v-if="a.formato !== 'LITRO'" class="text-slate-400">L</span>
              <input type="number" min="0" :value="a.precio || ''" :placeholder="'$ / ' + FORMATOS[a.formato].t.toLowerCase()" @change="precio(a.key, { precio: $event.target.value })" class="w-24 text-center border rounded px-1 py-0.5 font-mono">
            </div>
            <span v-else class="font-mono">{{ fmt$(a.precio) }} / {{ FORMATOS[a.formato].t.toLowerCase() }}<template v-if="a.formato !== 'LITRO'"> {{ a.capacidad }} L</template></span>
            <div v-if="a.precio && a.formato !== 'LITRO'" class="text-[9px] text-slate-400">{{ fmt$(a.precioLitro) }} por litro</div>
          </td>
          <td v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center">
            <button v-if="editable" @click="alternar(a, mt)" :class="['px-1.5 py-0.5 rounded-full font-bold text-[10px] border', a.mant[mt] ? ESTILO_MANT.chip[mt] + ' border-transparent' : 'border-dashed border-slate-300 text-slate-300 hover:text-slate-600']"><i :class="['fa-solid', a.mant[mt] ? 'fa-check' : 'fa-plus']"></i> {{ a.mant[mt] ? a.litros + ' L' : '' }}</button>
            <template v-else><span v-if="a.mant[mt]" :class="['px-1.5 py-0.5 rounded-full font-bold text-[10px]', ESTILO_MANT.chip[mt]]"><i class="fa-solid fa-check"></i> {{ a.litros }} L</span><span v-else class="text-slate-300">—</span></template>
          </td>
          <td class="p-2 text-right font-mono font-bold">{{ a.precio ? fmt$(a.costo) : 'sin precio' }}</td>
          <td class="p-2 text-[10px] text-slate-500">{{ a.hist ? a.hist.n + ' uso(s) · prom ' + a.hist.prom + ' L' : '—' }}</td>
          <td v-if="editable" class="p-2 text-center"><button @click="quitar(a)" class="text-rose-600" title="Quitar de este modelo"><i class="fa-solid fa-trash"></i></button></td>
        </tr>
      </tbody>
      <tfoot class="text-[11px]">
        <tr class="bg-amber-50 text-amber-900 font-bold"><td class="p-2 uppercase" colspan="3">Total aceites</td><td v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center"><div class="font-mono">{{ fmt$(costo.por[mt].aceites) }}</div><div class="text-[9px] font-normal">{{ costo.por[mt].litros }} L</div></td><td :colspan="editable ? 3 : 2"></td></tr>
        <tr class="bg-slate-900 text-white font-extrabold"><td class="p-2 uppercase" colspan="3">Total mantención <span class="font-normal normal-case text-slate-300">(filtros + aceites{{ costo.por['250'].extra || costo.por['500'].extra || costo.por['1000'].extra ? ' + adicional' : '' }})</span></td>
          <td v-for="mt in TIPOS_MANT" :key="mt" class="p-2 text-center"><div class="font-mono text-base text-[#35ff69]">{{ fmt$(costo.por[mt].total) }}</div><div class="text-[9px] font-normal text-slate-300">filtros {{ fmt$(costo.por[mt].filtros) }} · aceites {{ fmt$(costo.por[mt].aceites) }}</div></td><td :colspan="editable ? 3 : 2"></td></tr>
      </tfoot>
    </table>
  </div>`
};
export { fmt$ };

// ---------- PDF del modelo: solo los ítems con ✓ (filtros y aceites) y totales por mantención ----------
const esc = (x) => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const exportarPDFModelo = (g, titulo) => {
  const costo = mantDelModelo(g.marca, g.modelo);
  const tipos = g.tipos.filter(t => TIPOS_MANT.some(mt => vaEnMant(t, mt)));
  const aceites = A.aceitesEfectivos(g.marca, g.modelo).filter(a => TIPOS_MANT.some(mt => a.mant[mt]));
  const ck = (on, txt, mt) => (on ? `<span class="ck m${mt}">✓ ${esc(txt)}</span>` : '<span class="no">—</span>');
  const filasF = tipos.map(t => `<tr><td class="l"><b>${esc(t.tipo)}</b></td><td class="c">${t.cantidad}</td><td class="mono">${esc(t.mejor ? t.mejor.codigo : '—')}</td><td>${esc(t.mejor ? t.mejor.proveedor : '—')}${t.elegido ? ' <i>(elegido)</i>' : ''}</td><td class="mono">${fmt$(t.mejor ? t.mejor.precio : 0)}</td>${TIPOS_MANT.map(mt => `<td class="c">${ck(vaEnMant(t, mt), t.cantidad, mt)}</td>`).join('')}<td class="mono"><b>${fmt$(t.costo)}</b></td></tr>`).join('');
  const filasA = aceites.map(a => `<tr><td class="l"><b>${esc(a.nombre)}</b></td><td class="c">${a.litros} L</td><td>${esc(A.FORMATOS[a.formato].t)}${a.formato !== 'LITRO' ? ' ' + a.capacidad + ' L' : ''}</td><td class="mono">${a.precio ? fmt$(a.precio) : 'sin precio'}</td><td>${esc(a.formato === 'LITRO' ? a.litros + ' L' : A.textoEnvase(a))}</td>${TIPOS_MANT.map(mt => `<td class="c">${ck(a.mant[mt], a.litros + ' L', mt)}</td>`).join('')}<td class="mono"><b>${a.precio ? fmt$(a.costo) : '—'}</b></td></tr>`).join('');
  const tot = (k) => TIPOS_MANT.map(mt => `<td class="c mono"><b>${fmt$(costo.por[mt][k])}</b></td>`).join('');
  const logo = location.origin + location.pathname.replace(/[^/]*$/, '') + 'icons/logo-frc-neon.png';
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Filtros y aceites · ${esc(g.marca)} ${esc(g.modelo)}</title><style>
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Arial,Helvetica,sans-serif;color:#1e293b;margin:0;font-size:11px}
  .hoja{width:1040px;margin:0 auto}.hd{background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:12px 18px;border-bottom:4px solid #35ff69;border-radius:6px}.hd img{height:42px;width:140px;display:block}.hd b{font-size:18px;display:block;text-align:right}.hd span{font-size:9px;letter-spacing:2px;color:#94a3b8;text-transform:uppercase}
  .eq{margin:12px 0;font-size:13px;text-align:center}.eq b{font-size:15px}.eq small{color:#64748b}
  h3{margin:16px 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#0f172a;text-align:center}
  table{width:100%;border-collapse:collapse}th{background:#1e293b;color:#fff;text-align:center;padding:5px 6px 9px;font-size:9px;text-transform:uppercase;line-height:12px;vertical-align:top}td{padding:4px 6px 7px;border-bottom:1px solid #e2e8f0;text-align:center;vertical-align:top;line-height:16px}td.l,th.l{text-align:left}
  .c{text-align:center}.r{text-align:right}.mono{font-family:'Courier New',monospace;font-weight:700}.no{color:#cbd5e1}
  .ck{display:inline-block;padding:0 8px 4px;border-radius:9px;font-weight:700;font-size:10px;line-height:16px}.m250{background:#d1fae5;color:#065f46}.m500{background:#e0f2fe;color:#075985}.m1000{background:#ede9fe;color:#5b21b6}
  tr.sub td{background:#f1f5f9;font-weight:700}tr.tot td{background:#0f172a;color:#fff;font-size:13px}tr.tot td b{color:#35ff69}
  .ft{margin-top:12px;font-size:9px;color:#94a3b8;display:flex;justify-content:space-between}</style></head><body><div class="hoja">
  <div class="hd"><img src="${logo}" onerror="this.style.display='none'"><div><span>Operaciones · Filtros y aceites por mantención</span><b>${esc(titulo || (g.marca + ' · ' + g.modelo))}</b></div></div>
  <div class="eq"><b>${esc(titulo || '')}</b> <small>· ${g.equipos.length} equipo(s): ${g.equipos.map(e => 'AFI ' + esc(e.afi)).join(', ') || '—'}</small></div>
  <h3>Filtros</h3><table><tr><th class="l">Tipo</th><th class="c">Cant.</th><th>Código</th><th>Proveedor</th><th>Precio unit.</th>${TIPOS_MANT.map(mt => `<th class="c">${ETIQ_MANT[mt]}</th>`).join('')}<th>Costo</th></tr>
  ${filasF || '<tr><td colspan="9" class="c no">Sin filtros marcados</td></tr>'}<tr class="sub"><td colspan="5" class="l">Total filtros</td>${tot('filtros')}<td></td></tr></table>
  <h3>Aceites</h3><table><tr><th class="l">Aceite</th><th class="c">Litros</th><th>Formato</th><th>Precio</th><th>A pedir</th>${TIPOS_MANT.map(mt => `<th class="c">${ETIQ_MANT[mt]}</th>`).join('')}<th>Costo</th></tr>
  ${filasA || '<tr><td colspan="9" class="c no">Sin aceites marcados</td></tr>'}<tr class="sub"><td colspan="5" class="l">Total aceites</td>${tot('aceites')}<td></td></tr>
  <tr class="tot"><td colspan="5" class="l">TOTAL MANTENCIÓN (filtros + aceites${TIPOS_MANT.some(mt => costo.por[mt].extra) ? ' + adicional' : ''})</td>${tot('total')}<td></td></tr></table>
  <div class="ft"><span>Fast Rental Chile · costo de aceite en tineta / tambor = litros × (precio del envase ÷ litros del envase)</span><span>Generado ${new Date().toLocaleString('es-CL')}</span></div>
  </div></body></html>`;
  descargarPDF(html, `Filtros_y_aceites_${String(g.marca + '_' + g.modelo).replace(/[^\w-]+/g, '_')}.pdf`);
};
/** Dibuja la hoja en un iframe oculto y la descarga como PDF (html2canvas + jsPDF). */
const cargarScript = (src, glob) => (window[glob] ? Promise.resolve() : new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar ' + glob + ' (¿sin internet?)')); document.head.appendChild(s); }));
export const generandoPDF = Vue.ref(false);
const descargarPDF = async (html, nombre) => {
  if (generandoPDF.value) return;
  generandoPDF.value = true;
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;left:-12000px;top:0;width:1100px;height:800px;border:0';
  document.body.appendChild(fr);
  try {
    await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'html2canvas');
    await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'jspdf');
    await new Promise(ok => { fr.onload = ok; fr.srcdoc = html; });
    const doc = fr.contentDocument;
    await Promise.all([...doc.images].map(im => (im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; }))));
    doc.body.style.padding = '24px';
    fr.style.height = doc.body.scrollHeight + 60 + 'px';
    const canvas = await window.html2canvas(doc.body, { scale: 2, backgroundColor: '#ffffff', useCORS: true, windowWidth: 1100 });
    const { jsPDF } = window.jspdf;
    const vertical = canvas.height / canvas.width > 0.78;   // hoja alta (muchos ítems) → A4 vertical aprovecha mejor
    const pdf = new jsPDF({ orientation: vertical ? 'portrait' : 'landscape', unit: 'mm', format: 'a4' });
    // Siempre UNA página: se achica lo necesario para que quepa entero y se centra (2026-12-03)
    const W = vertical ? 210 : 297, H = vertical ? 297 : 210, m = 6;
    const k = Math.min((W - 2 * m) / canvas.width, (H - 2 * m) / canvas.height);
    const w = canvas.width * k, h = canvas.height * k;
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (W - w) / 2, m, w, h);
    pdf.save(nombre);
  } catch (e) { alert('No se pudo generar el PDF: ' + (e.message || e)); }
  finally { fr.remove(); generandoPDF.value = false; }
};

/** "+ Agregar filtro" dentro de un modelo: abre el formulario de código ya enlazado a ese modelo (2026-12-03). */
import { nuevoCodigo, formCodigo } from './filtros.service.js';
export const nuevoFiltroModelo = (g) => {
  nuevoCodigo();
  const f = formCodigo.value; if (!f) return;
  f.aplicaciones = [{ id: null, equipoMarca: g.marca, equipoModelo: g.modelo, tipo: f.tipo || '', cantidad: 1 }];
};

// ---------- EDITAR MARCA / MODELO DE UN MODELO (2026-12-10) ----------
// Cambia la marca y el modelo de todos los filtros del modelo (bd_filtros) y de sus aceites (bd_aceites_modelo),
// para que calcen con el Inventario (ej. "SIN MARCA · 275CSX" → "SULLAIR · 275CSX"). Si ya existe, se juntan.
export const formModelo = Vue.ref(null);
export const guardandoModelo = Vue.ref(false);
export const editarModelo = (g) => { formModelo.value = { g, marca: g.marca || '', modelo: g.modelo || '' }; };
export const modeloExiste = (f) => { const M = normTxt(f.marca), Mo = normTxt(f.modelo); return !(M === f.g.marca && Mo === f.g.modelo) && dbFiltros.value.some(a => a.equipoMarca === M && a.equipoModelo === Mo); };
export const guardarModelo = async () => {
  const f = formModelo.value; if (!f) return;
  const marca = normTxt(f.marca), modelo = normTxt(f.modelo);
  if (!modelo) return alert('El modelo no puede quedar vacío.');
  if (marca === f.g.marca && modelo === f.g.modelo) { formModelo.value = null; return; }
  if (modeloExiste(f) && !confirm(`Ya existe "${marca || 'SIN MARCA'} · ${modelo}" en Filtros. Los filtros de este modelo se juntarán con ese. ¿Continuar?`)) return;
  const ids = f.g.apps.map(a => a.appId || a.id).filter(x => x != null);
  guardandoModelo.value = true;
  try {
    await sb(supabaseClient.from(TABLA_FILTROS).update({ equipo_marca: marca, equipo_modelo: modelo, updated_at: new Date().toISOString() }).in('id', ids));
    aplicarLocal(ids, { equipoMarca: marca, equipoModelo: modelo });
    try {   // aceites guardados del modelo (si la tabla existe)
      let q = supabaseClient.from('bd_aceites_modelo').update({ equipo_marca: marca, equipo_modelo: modelo, updated_at: new Date().toISOString() }).eq('equipo_modelo', f.g.modelo);
      q = f.g.marca ? q.eq('equipo_marca', f.g.marca) : q.or('equipo_marca.is.null,equipo_marca.eq.');
      await sb(q); await A.cargarAceitesModelo(true);
    } catch (e) { console.warn('[Filtros] aceites del modelo', e); }
    formModelo.value = null;
  } catch (err) { alert('No se pudo cambiar el modelo: ' + errMsg(err)); }
  finally { guardandoModelo.value = false; }
};
