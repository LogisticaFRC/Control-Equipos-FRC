// =====================================================================
// INVENTARIO AFI · Modal "Agregar Nuevo Equipo"
// =====================================================================
import template from './modal-nuevo-equipo.template.js';
import { showModalNuevoEquipo, formNuevoEquipo, guardarNuevoEquipo, elegirTipoAcc } from './inventario.service.js';
import { TIPOS_ACC, equiposParaEnlace, textoEq } from './accesorios.js';   // 2026-12-23: alta de accesorios

export default {
  name: 'ModalNuevoEquipo',
  template,
  setup() {
    const opcEnlace = Vue.computed(() => equiposParaEnlace((TIPOS_ACC.find(x => x.k === formNuevoEquipo.value.tipoAcc) || TIPOS_ACC[TIPOS_ACC.length - 1]).clase));
    const puedeGuardar = Vue.computed(() => { const f = formNuevoEquipo.value; return Boolean(String(f.afi || '').trim()) && (f.esAcc ? Boolean(f.tipoAcc) && (f.tipoAcc !== 'OTRO' || Boolean(String(f.tipoOtro || '').trim())) : Boolean(f.tipo)); });
    return { showModalNuevoEquipo, formNuevoEquipo, guardarNuevoEquipo, elegirTipoAcc, TIPOS_ACC, opcEnlace, textoEq, puedeGuardar };
  }
};
