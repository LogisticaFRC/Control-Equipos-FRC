// =====================================================================
// CORE · BOTÓN VOLVER (2026-12-16)
// Solo cuenta como "paso" el CAMBIO DE MÓDULO. Lo que estaba abierto al salir (Perfil de equipo y su pestaña,
// la ventana del report en la Pedida, la OT abierta en el módulo OT…) se guarda con ese paso: al volver
// se reabre tal cual. Abrir / cerrar una ventana emergente con la X NO crea pasos.
// Funciona con el botón Volver del encabezado y con el botón atrás del navegador / mouse.
// Otros módulos se suman con (window.__frcNav = window.__frcNav || []).push({ nombre, capturar, restaurar }).
// =====================================================================
import { currentTab, dbEquipos, usuarioActivo } from './store.js';
import { moduloDeTab } from './menu.js';
import { showPerfilEquipoModal, perfilEquipo, perfilTab, abrirPerfilEquipo } from '../modules/inventario/perfil.service.js';
import { mismoAfi } from './utils.js';

const { ref, computed, watch, nextTick } = Vue;
const MAX = 40;
export const pilaNav = ref([]);   // estados anteriores: { tab, afi, ptab, extra }
// Proveedores en window.__frcNav (sin import, para no crear importaciones circulares): [{ nombre, capturar, restaurar }]
const proveedores = { get value() { return (window.__frcNav = window.__frcNav || []); } };
let restaurando = false;

/** Un módulo registra lo que hay que recordar de él (ventana abierta, vista…). capturar() debe ser chico y serializable. */
export const registrarEstado = (nombre, { capturar, restaurar }) => {
  const l = proveedores.value; const i = l.findIndex(p => p.nombre === nombre);
  if (i >= 0) l.splice(i, 1); l.push({ nombre, capturar, restaurar });
};
const estadoActual = () => {
  const extra = {};
  proveedores.value.forEach(p => { try { extra[p.nombre] = p.capturar() ?? null; } catch (_) { extra[p.nombre] = null; } });
  return { tab: currentTab.value, afi: showPerfilEquipoModal.value && perfilEquipo.value ? String(perfilEquipo.value.afi || '') : '', ptab: perfilTab.value, extra };
};
let ultimo = null;

watch(() => JSON.stringify(estadoActual()), () => {
  const ahora = estadoActual();
  // cambios del mismo momento (cerrar ventana + ir a otro módulo) llegan juntos: "ultimo" aún tiene la ventana abierta
  if (!restaurando && usuarioActivo.value && ultimo && ultimo.tab !== ahora.tab) {
    pilaNav.value = [...pilaNav.value, ultimo].slice(-MAX);
    try { history.pushState({ frcNav: pilaNav.value.length }, '', '#' + ahora.tab); } catch (_) { /* sin historial */ }
  }
  ultimo = ahora;
});

/** Texto de la pantalla a la que se vuelve. */
export const destinoVolver = computed(() => {
  const e = pilaNav.value[pilaNav.value.length - 1];
  if (!e) return '';
  const m = moduloDeTab(e.tab);
  return (m && m.label ? m.label : e.tab) + (e.afi ? ' · Perfil AFI ' + e.afi : '');
});
export const puedeVolver = computed(() => pilaNav.value.length > 0);

const restaurar = (e) => {
  restaurando = true;
  try {
    currentTab.value = e.tab;
    if (e.afi) {
      const eq = dbEquipos.value.find(x => mismoAfi(x.afi, e.afi));
      if (eq) { abrirPerfilEquipo(eq); if (e.ptab) perfilTab.value = e.ptab; }
    } else if (showPerfilEquipoModal.value) showPerfilEquipoModal.value = false;
  } finally { restaurando = false; }
  ultimo = { ...estadoActual(), tab: e.tab };
  // ventanas / vistas de los módulos: cuando el módulo ya está montado
  nextTick(() => proveedores.value.forEach(p => { try { p.restaurar((e.extra || {})[p.nombre] ?? null); } catch (err) { console.warn('[Volver]', p.nombre, err); } }));
};
const sacar = () => { const l = [...pilaNav.value]; const e = l.pop(); pilaNav.value = l; return e; };

/** Botón Volver: usa el historial del navegador (así el botón atrás y este quedan iguales). */
export const volver = () => {
  if (!pilaNav.value.length) return;
  if (history.state && history.state.frcNav) history.back();
  else restaurar(sacar());
};
window.addEventListener('popstate', () => {
  if (!usuarioActivo.value || !pilaNav.value.length) return;
  restaurar(sacar());
});
/** Al iniciar / cerrar sesión se parte de cero. */
watch(() => { const u = usuarioActivo.value; return u ? String(u.id || u.auth_id || u.usuario || u.nombre || 'u') : ''; },
  (u) => { pilaNav.value = []; ultimo = u ? estadoActual() : null; }, { immediate: true });
