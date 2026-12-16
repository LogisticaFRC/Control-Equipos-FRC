// =====================================================================
// CORE · BOTÓN VOLVER (2026-12-16)
// Guarda por dónde se va navegando (módulo + Perfil de equipo abierto y su pestaña) y permite
// volver a la pantalla anterior: botón "Volver" del encabezado, botón atrás del navegador y del mouse.
// =====================================================================
import { currentTab, dbEquipos, usuarioActivo } from './store.js';
import { moduloDeTab } from './menu.js';
import { showPerfilEquipoModal, perfilEquipo, perfilTab, abrirPerfilEquipo } from '../modules/inventario/perfil.service.js';
import { mismoAfi } from './utils.js';

const { ref, computed, watch } = Vue;
const MAX = 40;
export const pilaNav = ref([]);   // estados anteriores: { tab, afi, ptab }
let restaurando = false;

const estadoActual = () => ({ tab: currentTab.value, afi: showPerfilEquipoModal.value && perfilEquipo.value ? String(perfilEquipo.value.afi || '') : '', ptab: perfilTab.value });
const clave = (e) => `${e.tab}|${e.afi}`;
let ultimo = null;

watch(() => clave(estadoActual()), () => {
  const ahora = estadoActual();
  if (restaurando || !usuarioActivo.value) { ultimo = ahora; return; }
  if (ultimo && clave(ultimo) !== clave(ahora)) {
    pilaNav.value = [...pilaNav.value, ultimo].slice(-MAX);
    try { history.pushState({ frcNav: pilaNav.value.length }, '', '#' + ahora.tab); } catch (_) { /* sin historial */ }
  }
  ultimo = ahora;
});   // cambios del mismo momento (cerrar perfil + ir a otro módulo) = un solo paso
// la pestaña del perfil se recuerda sin crear un paso nuevo
watch(perfilTab, (t) => { if (ultimo && ultimo.afi) ultimo = { ...ultimo, ptab: t }; });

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
    ultimo = estadoActual();
  } finally { restaurando = false; }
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
/** Al cerrar sesión se borra el recorrido. */
watch(() => { const u = usuarioActivo.value; return u ? String(u.id || u.auth_id || u.usuario || u.nombre || 'u') : ''; }, (u) => { pilaNav.value = []; ultimo = u ? estadoActual() : null; }, { immediate: true });
