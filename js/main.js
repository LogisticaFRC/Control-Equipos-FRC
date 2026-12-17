// =====================================================================
// MAIN · Punto de entrada: arma la app, el header/menú y registra los módulos
// =====================================================================
import { volver, puedeVolver, destinoVolver } from './core/navegacion.js';   // botón Volver (2026-12-16)
import { usuarioActivo, isAdmin, isSubadmin, esAdminGeneral, puedeEditar, currentTab, config, cargarDatosDesdeSupabase, puedeVerModulo, cargoDe, esTotemDe } from './core/store.js';

// Módulos (pantallas)
import DashboardView from './modules/dashboard/dashboard.view.js';
import InventarioView from './modules/inventario/inventario.view.js';
import ProgramasView from './modules/programas/programas.view.js';
import ReparacionView from './modules/taller/reparacion.view.js';
import TallerView from './modules/taller/taller.view.js';
import { cargarProblemas } from './modules/taller/taller.service.js';
import { cargarLugaresNuevos } from './modules/areas/lugares-nuevos.js';
import PedidaRepuestosView from './modules/repuestos/pedida.view.js';
import IndicadoresView from './modules/indicadores/indicadores.view.js';   // Indicadores (KPI) · 2026-11-18   // Repuestos y compras → Pedida de repuestos
import { cargarPedidos } from './modules/repuestos/pedida.service.js';
import FirmaPad from './core/firma-pad.js';
import MovimientosView from './modules/movimientos/movimientos.view.js';
import HistorialView from './modules/historial/historial.view.js';
import AceitesView from './modules/aceites/aceites.view.js';
import ConfiguracionView from './modules/configuracion/configuracion.view.js';
import FormatosView from './modules/formatos/formatos.view.js';
import DocumentosGeneralesView from './modules/formatos/documentos-generales.view.js';   // 2026-11-24
import CalculadoraArriendoView from './modules/ventas/calculadora.view.js';
import CambiosEstado, { cargarCambiosEstado } from './modules/estados/cambios-estado.view.js';   // cambios de estado de técnicos (2026-11-30)
import ComprasActivos from './modules/finanzas/compras.view.js';   // Finanzas: compras de activos (solo Finanzas · 2026-11-30)
import SigemaRestantes from './modules/sigema/sigema-restantes.view.js';   // equipos de SIGEMA que no están en la web (2026-11-30)
import CompiteView from './modules/compite/compite.view.js';
import RutasView from './modules/rutas/rutas.view.js';
import ContratosView from './modules/oficina/contratos.view.js';
import EntradasSalidasView from './modules/entradas/entradas.view.js';   // entradas y salidas de equipos (2026-12-07)   // OFICINA TÉCNICA · Contratos (2026-12-03)   // calculador de ruta de mecánicos (2026-12-02)   // COMPITE: seguimiento semanal de Operaciones (2026-11-30)
import PanelTv from './modules/pruebas/panel-tv.view.js';   // 2026-11-30 (prueba, solo Admin general)   // 2026-11-24 (prueba, solo Admin general)
import FiltrosView from './modules/filtros/filtros.view.js';
import BodegaView from './modules/bodega/bodega.view.js';
import MinutasView from './modules/minutas/minutas.view.js';
import OtView from './modules/ot/ot.view.js';
import OcView from './modules/oc/oc.view.js';
import EppView from './modules/epp/epp.view.js';
import RiesgosFatalidad from './modules/seguridad/riesgos-fatalidad.view.js';
import RiesgosRf from './modules/seguridad/riesgos-rf.view.js';   // Seguridad → 31 Riesgos de Fatalidad Codelco (2026-11-18)   // Seguridad → Riesgos de fatalidad Codelco (2026-11-18)
import VehiculosView from './modules/vehiculos/vehiculos.view.js';
import FallasView from './modules/fallas/fallas.view.js';
import CostosView from './modules/costos/costos.view.js';
import RecordatoriosView from './modules/recordatorios/recordatorios.view.js';
import MotoresView from './modules/motores/motores.view.js';
import MecanicoApp from './modules/mecanicos/app.view.js';
import TotemView from './modules/taller/totem.view.js';
import { activarElegirFoto } from './core/elegir-foto.js';   // 2026-11-27: al subir una foto, elegir Cámara o Galería (celular/tablet)
import { InstalarApp, AvisoVersion } from './core/instalar-app.js';   // botón Instalar app + aviso de versión nueva
activarElegirFoto();
import MecanicosPanelView from './modules/mecanicos/panel.view.js';
import { ChoferesPanelView } from './modules/mecanicos/chofer-checklist.view.js';   // Personal Técnico → Choferes (2026-11-17)
import { esModoMecanico, esSupervisorMec, vistaAppForzada } from './modules/mecanicos/mecanicos.service.js';
import { TareaItem, RecordatoriosCampana, RecordatoriosAvisos } from './modules/recordatorios/avisos.view.js';
import PorFirmar from './modules/mecanicos/por-firmar.view.js';
import { recordarDocPedido, abrirDocPedido, generandoDoc } from './modules/mecanicos/doc-app.js';   // PDF al momento: enlaces ?doc=APP-<id> (2026-11-20)
recordarDocPedido();   // supervisor FRC: intervenciones y OT de taller por firmar (2026-11-19)
import { iniciarMotorAvisos, borrarCacheAvisos } from './modules/recordatorios/recordatorios.service.js';
import CausasProbables from './modules/fallas/causas-probables.view.js';
import TablaHistorial from './modules/historial/tabla-historial.view.js';
import AreasView from './modules/areas/areas.view.js';
import SelectorLocacion from './modules/areas/selector-locacion.view.js';
import DocumentosCarpeta from './modules/formatos/documentos-carpeta.view.js';
import LoginView from './modules/configuracion/login.view.js';
import { restaurandoSesion, restaurarSesion } from './core/sesion.js';

// Modales
import PerfilEquipo from './modules/inventario/perfil-equipo.view.js';
import ModalNuevoEquipo from './modules/inventario/modal-nuevo-equipo.view.js';
import FormMantencion from './modules/historial/form-mantencion.view.js';
import ModalMovimiento from './modules/movimientos/modal-movimiento.view.js';
import ModalPrograma from './modules/programas/modal-programa.view.js';
import ModalAsignarEquipo from './modules/programas/modal-asignar.view.js';
import BajaEquipo from './modules/inventario/baja-equipo.view.js';

import { showPerfilEquipoModal } from './modules/inventario/perfil.service.js';
import { showModalNuevoEquipo } from './modules/inventario/inventario.service.js';
import { showFormMantencionModal, abrirFormularioNuevaMantencion } from './modules/historial/historial.service.js';
import { showModalMovimiento } from './modules/movimientos/movimientos.service.js';
import { showModalPrograma, showModalAsignarEquipo } from './modules/programas/programas.service.js';
import { logout, headerStyle, bodyStyle, logoSrc, onLogoError, cargarConfiguracionGuardada, cargarUsuariosDesdeSupabase, abrirCambioClave } from './modules/configuracion/configuracion.service.js';
import CambiarClave from './modules/configuracion/cambiar-clave.view.js';

const { createApp, onMounted, onBeforeUnmount, watchEffect, ref, reactive, computed, watch } = Vue;

import EnConstruccionView from './modules/general/en-construccion.view.js';
// Menú lateral agrupado por áreas (Operaciones, Ventas, Seguridad, RRHH, General) → ver core/menu.js
import { AREAS, areaDeTab, moduloDeTab, menuAbierto, gruposDeArea, veModuloRestringido } from './core/menu.js';
import InicioView from './modules/general/inicio.view.js';

const template = /* html */ `
  <div v-if="restaurandoSesion" class="min-h-screen flex items-center justify-center bg-slate-900 w-full flex-grow text-slate-300 text-sm font-semibold">
    <i class="fa-solid fa-spinner fa-spin mr-2"></i> Cargando...
  </div>
  <login-view v-else-if="!usuarioActivo"></login-view>
  <!-- MECÁNICO: plataforma móvil propia (modules/mecanicos/app.view.js) -->
  <!-- TÓTEM del taller: solo las naves, pantalla completa bloqueada con contraseña (modules/taller/totem.view.js) -->
  <totem-view v-else-if="esTotem" :salir="salir"></totem-view>
  <mecanico-app v-else-if="esModoMecanico" :salir="salir"></mecanico-app>

  <template v-else>
    <header :style="headerStyle" class="text-white shadow-lg sticky top-0 z-40 transition-colors duration-300">
      <div class="max-w-[1400px] mx-auto px-4 py-3 flex flex-wrap justify-between items-center gap-4">
        <div class="flex items-center gap-3 min-w-0">
          <!-- Botón menú (hamburguesa) -->
          <button @click="menuAbierto = true" title="Menú" aria-label="Abrir menú"
            class="w-10 h-10 shrink-0 rounded-lg hover:bg-white/10 flex items-center justify-center transition border border-white/10">
            <i class="fa-solid fa-bars text-lg"></i>
          </button>
          <button v-if="puedeVolver" @click="volver" :title="'Volver a: ' + destinoVolver" aria-label="Volver a la pantalla anterior"
            class="h-10 shrink-0 rounded-lg hover:bg-white/10 flex items-center gap-1.5 px-2.5 transition border border-white/10 text-sm font-bold">
            <i class="fa-solid fa-arrow-left"></i><span class="hidden sm:inline">Volver</span>
          </button>
          <button @click="switchTab('inicio')" title="Ir al inicio" class="bg-white p-1 rounded-lg w-12 h-12 shrink-0 flex items-center justify-center overflow-hidden border border-slate-700 shadow-sm hover:ring-2 hover:ring-white/40 transition">
            <img :src="logoSrc" @error="onLogoError" referrerpolicy="no-referrer" alt="Logo" class="max-h-full max-w-full object-contain">
          </button>
          <div class="min-w-0">
            <h1 class="font-bold text-lg leading-tight truncate">{{ config.title }}</h1>
            <p class="text-xs text-slate-300 opacity-90 truncate">
              <span :class="['font-bold', areaActual.color]"><i :class="['fa-solid mr-1', areaActual.icon]"></i>{{ areaActual.label }}</span>
              <i class="fa-solid fa-chevron-right text-[9px] mx-1.5 opacity-60"></i>{{ moduloActual.label }}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-3">
          <button v-if="puedeEditar && enOperaciones" @click="abrirFormularioNuevaMantencion()" class="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold px-3 py-1.5 rounded-lg text-xs transition flex items-center gap-1.5 shadow-md">
            <i class="fa-solid fa-plus-circle text-sm"></i> Agregar Mantención
          </button>
          <span v-if="cargoDe(usuarioActivo)" class="hidden sm:inline text-[11px] font-bold text-white/80 bg-white/10 border border-white/15 rounded-full px-2.5 py-1 whitespace-nowrap"><i class="fa-solid fa-id-badge mr-1"></i>{{ cargoDe(usuarioActivo) }}</span>
          <div class="text-right text-xs">
            <span v-if="esAdminGeneral" class="inline-block px-2.5 py-1 rounded-full bg-emerald-500 text-slate-950 font-bold shadow-sm whitespace-nowrap"><i class="fa-solid fa-crown mr-1"></i> {{ usuarioActivo.nombre }} (Admin general)</span>
            <span v-else-if="areaActual.directo" class="inline-block px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 font-semibold border border-slate-700 whitespace-nowrap"><i class="fa-solid fa-user mr-1"></i> {{ usuarioActivo.nombre }}</span>
            <span v-else-if="isAdmin" class="inline-block px-2.5 py-1 rounded-full bg-emerald-500 text-slate-950 font-bold shadow-sm whitespace-nowrap"><i class="fa-solid fa-user-shield mr-1"></i> {{ usuarioActivo.nombre }} (Admin {{ areaActual.label }})</span>
            <span v-else-if="isSubadmin" class="inline-block px-2.5 py-1 rounded-full bg-sky-500 text-slate-950 font-bold shadow-sm whitespace-nowrap"><i class="fa-solid fa-user-gear mr-1"></i> {{ usuarioActivo.nombre }} (Subadmin {{ areaActual.label }})</span>
            <span v-else class="inline-block px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 font-semibold border border-slate-700 whitespace-nowrap"><i class="fa-solid fa-eye mr-1"></i> {{ usuarioActivo.nombre }} (Lectura)</span>
          </div>
          <recordatorios-campana></recordatorios-campana>
          <button @click="abrirCambioClave" title="Cambiar mi contraseña" aria-label="Cambiar mi contraseña" class="bg-white/10 hover:bg-white/20 text-white px-2.5 py-1.5 rounded-lg text-xs transition border border-white/10"><i class="fa-solid fa-key"></i></button>
          <button @click="salir" class="bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition flex items-center gap-1.5 shadow"><i class="fa-solid fa-right-from-bracket"></i> Salir</button>
        </div>
      </div>
    </header>

    <!-- Menú lateral (se abre con el botón hamburguesa) -->
    <transition enter-active-class="transition-opacity duration-200" leave-active-class="transition-opacity duration-200" enter-from-class="opacity-0" leave-to-class="opacity-0">
      <div v-if="menuAbierto" @click="menuAbierto = false" class="fixed inset-0 bg-slate-950/50 z-50"></div>
    </transition>
    <aside :class="['fixed top-0 left-0 h-full w-72 max-w-[85vw] bg-slate-900 text-slate-200 z-50 flex flex-col transition-transform duration-300', menuAbierto ? 'translate-x-0 shadow-2xl' : '-translate-x-full']"
      :aria-hidden="!menuAbierto">
      <div class="flex items-center justify-between px-4 py-4 border-b border-slate-800">
        <span class="font-extrabold text-white tracking-wide text-sm"><i class="fa-solid fa-bars mr-2 text-slate-400"></i>Menú</span>
        <button @click="menuAbierto = false" aria-label="Cerrar menú" class="w-8 h-8 rounded-md hover:bg-white/10 flex items-center justify-center"><i class="fa-solid fa-xmark text-lg"></i></button>
      </div>
      <nav class="flex-1 overflow-y-auto py-2">
        <div v-for="a in areas" :key="a.key" class="px-2">
          <!-- Área de un solo botón (Inicio) -->
          <button v-if="a.directo" @click="switchTab(a.modulos[0].key)"
            :class="['w-full flex items-center gap-2.5 px-3 py-2.5 mb-1 rounded-md text-xs font-extrabold uppercase tracking-wider transition', currentTab === a.modulos[0].key ? 'bg-white/15 text-white' : 'hover:bg-white/5']">
            <i :class="['fa-solid w-4 text-center', a.icon, a.color]"></i>{{ a.label }}
          </button>
          <template v-else>
          <button @click="areasAbiertas[a.key] = !areasAbiertas[a.key]"
            class="w-full flex items-center justify-between px-3 py-2.5 rounded-md hover:bg-white/5 text-xs font-extrabold uppercase tracking-wider">
            <span class="flex items-center gap-2.5"><i :class="['fa-solid w-4 text-center', a.icon, a.color]"></i>{{ a.label }}</span>
            <i :class="['fa-solid fa-chevron-down text-[10px] text-slate-500 transition-transform', areasAbiertas[a.key] ? 'rotate-180' : '']"></i>
          </button>
          <div v-show="areasAbiertas[a.key]" class="pb-2">
            <template v-for="g in gruposDeArea(a)" :key="g.key || 'sin'">
            <div v-if="g.key" class="flex items-center gap-2 pl-6 pr-3 pt-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
              <i :class="['fa-solid w-3 text-center', g.icon, a.color]"></i>{{ g.label }}
            </div>
            <button v-for="m in g.modulos" :key="m.key" @click="switchTab(m.key)"
              :class="['w-full flex items-center gap-2.5 pl-9 pr-3 py-2 rounded-md text-sm transition text-left', currentTab === m.key ? 'bg-white/15 text-white font-bold' : 'text-slate-300 hover:bg-white/5 hover:text-white']">
              <i :class="['fa-solid w-4 text-center text-xs', m.icon]"></i>
              <span class="flex-1">{{ m.label }}</span>
              <span v-if="m.count" class="text-[10px] font-bold bg-slate-800 text-slate-400 rounded-full px-2 py-0.5">{{ m.count() }}</span>
              <span v-if="m.alerta && m.alerta()" class="text-[10px] font-black bg-rose-500 text-white rounded-full px-2 py-0.5" :title="m.key === 'areas' ? 'Lugares nuevos escritos por choferes' : m.key === 'pedidaRepuestos' ? 'Pedidos de repuestos pendientes' : 'Fallas de inspección esperando OT'"><i class="fa-solid fa-bell mr-0.5"></i>{{ m.alerta() }}</span>
              <span v-if="m.placeholder" class="text-[9px] font-bold uppercase text-amber-400/80">Pronto</span>
            </button>
            </template>
          </div>
          </template>
        </div>
      </nav>
      <div class="px-4 py-3 border-t border-slate-800 text-[11px] text-slate-500 truncate"><i class="fa-solid fa-user mr-1"></i>{{ usuarioActivo.nombre }}</div>
    </aside>

    <main class="max-w-[1400px] mx-auto px-4 py-6 flex-grow w-full">
      <inicio-view v-if="currentTab === 'inicio'"></inicio-view>
      <dashboard-view v-if="currentTab === 'dashboard'"></dashboard-view>
      <inventario-view v-if="currentTab === 'inventario'"></inventario-view>
      <vehiculos-view v-if="currentTab === 'vehiculos'"></vehiculos-view>
      <programas-view v-if="currentTab === 'progMantencion'" tipo="MANTENCION"></programas-view>
      <reparacion-view v-if="currentTab === 'progReparacion'"></reparacion-view>
      <motores-view v-if="currentTab === 'progMotores'"></motores-view>
      <mecanicos-panel-view v-if="currentTab === 'mecPanel' && esSupervisorMec"></mecanicos-panel-view>
      <choferes-panel-view v-if="currentTab === 'choferPanel' && esSupervisorMec" :puede-eliminar="isAdmin"></choferes-panel-view>
      <minutas-view v-if="currentTab === 'minutas'"></minutas-view>
      <ot-view v-if="currentTab === 'ot'"></ot-view>
      <pedida-repuestos-view v-if="currentTab === 'pedidaRepuestos'"></pedida-repuestos-view>
      <indicadores-view v-if="currentTab === 'indicadores'"></indicadores-view>
      <oc-view v-if="currentTab === 'oc'"></oc-view>
      <epp-view v-if="currentTab === 'epp'"></epp-view>
      <riesgos-rf v-if="currentTab === 'riesgosRf'"></riesgos-rf>
      <riesgos-fatalidad v-if="currentTab === 'riesgosEcf'"></riesgos-fatalidad>
      <areas-view v-if="currentTab === 'areas'"></areas-view>
      <movimientos-view v-if="currentTab === 'movimientos'"></movimientos-view>
      <historial-view v-if="currentTab === 'hojaVida'"></historial-view>
      <fallas-view v-if="currentTab === 'fallas'"></fallas-view>
      <costos-view v-if="currentTab === 'costosMant'"></costos-view>
      <recordatorios-view v-if="currentTab === 'misTareas'"></recordatorios-view>
      <aceites-view v-if="currentTab === 'aceites'"></aceites-view>
      <filtros-view v-if="currentTab === 'filtros'"></filtros-view>
      <bodega-view v-if="currentTab === 'bodega'"></bodega-view>
      <formatos-view v-if="currentTab === 'formatos'"></formatos-view>
      <documentos-generales-view v-if="currentTab === 'docGenerales'"></documentos-generales-view>
      <calculadora-arriendo-view v-if="currentTab === 'calcArriendo' && esAdminGeneral"></calculadora-arriendo-view>
      <panel-tv v-if="currentTab === 'panelTv' && esAdminGeneral"></panel-tv>
      <cambios-estado v-if="currentTab === 'cambiosEstado'"></cambios-estado>
      <compras-activos v-if="currentTab === 'comprasActivos' && veModuloRestringido('comprasActivos')"></compras-activos>
      <sigema-restantes v-if="currentTab === 'sigemaRestantes'"></sigema-restantes>
      <rutas-view v-if="currentTab === 'rutas'"></rutas-view>
      <entradas-salidas-view v-if="currentTab === 'entradasSalidas'"></entradas-salidas-view>
      <contratos-view v-if="currentTab === 'contratos' && veModuloRestringido('contratos')"></contratos-view>
      <compite-view v-if="currentTab === 'compite' && veModuloRestringido('compite')"></compite-view>
      <configuracion-view v-if="currentTab === 'configuracion'"></configuracion-view>
      <en-construccion-view v-if="moduloActual.placeholder"></en-construccion-view>
    </main>

    <!-- Modales (el orden define cuál queda encima) -->
    <perfil-equipo v-if="showPerfilEquipoModal"></perfil-equipo>
    <modal-nuevo-equipo v-if="showModalNuevoEquipo"></modal-nuevo-equipo>
    <form-mantencion v-if="showFormMantencionModal"></form-mantencion>
    <modal-movimiento v-if="showModalMovimiento"></modal-movimiento>
    <modal-programa v-if="showModalPrograma"></modal-programa>
    <modal-asignar-equipo v-if="showModalAsignarEquipo"></modal-asignar-equipo>
    <baja-equipo></baja-equipo>
    <cambiar-clave></cambiar-clave>
    <recordatorios-avisos></recordatorios-avisos>   <!-- Mis Tareas: avisos, resumen al entrar y ventana Nueva tarea -->
    <por-firmar></por-firmar>   <!-- Supervisor FRC: botón "Por firmar" (intervenciones + OT de taller con firma del mecánico) -->
    <div v-if="generandoDoc" class="fixed inset-0 z-[90] bg-slate-900/40 flex items-center justify-center"><div class="bg-white rounded-2xl px-6 py-4 font-bold shadow-xl"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Armando el PDF…</div></div>
    <!-- Vista previa de la app de mecánicos (panel MECÁNICOS → "Ver la app como mecánico") -->
    <div v-if="vistaAppForzada" class="fixed inset-0 z-[75] bg-slate-900/80 overflow-y-auto"><mecanico-app preview :salir="cerrarVistaApp"></mecanico-app></div>
  </template>
  <!-- Aviso "Hay una versión nueva · Actualizar" (core/instalar-app.js) -->
  <aviso-version></aviso-version>
`;

const app = createApp({
  template,
  setup() {
    // <title> y color de fondo del <body> están fuera de #app, se sincronizan aquí
    // (en el original usaban {{ }} y :style fuera de Vue, por lo que nunca funcionaban)
    watchEffect(() => {
      document.title = config.value.title || 'Control AFI';
      document.body.style.backgroundColor = bodyStyle.value.backgroundColor;
    });

    // Favicon (ícono de la pestaña) = logo de la empresa configurado
    watchEffect(() => {
      let link = document.getElementById('favicon');
      if (!link) {
        link = document.createElement('link');
        link.id = 'favicon';
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = logoSrc.value;
    });

    // ---- Menú lateral ----
    const areaActual = computed(() => areaDeTab(currentTab.value));
    const moduloActual = computed(() => moduloDeTab(currentTab.value));
    const enOperaciones = computed(() => areaActual.value.key === 'operaciones');   // "Agregar Mantención" solo aquí
    // Grupos desplegados: se abre el del área actual
    const areasAbiertas = reactive(Object.fromEntries(AREAS.map(a => [a.key, false])));
    watch(areaActual, (a) => { areasAbiertas[a.key] = true; }, { immediate: true });

    // Menú según el perfil del usuario: solo los módulos que puede ver (Inicio y Mis Tareas siempre)
    const areasVisibles = computed(() => AREAS
      .filter(a => !a.soloSupervisor || esSupervisorMec.value)   // MECÁNICOS: solo Admin general / supervisores
      .filter(a => !a.soloAdminGeneral || esAdminGeneral.value)   // PRUEBAS: solo Admin general (2026-11-24)
      .map(a => ({ ...a, modulos: a.modulos.filter(m => (m.enMenu !== false || !puedeVerModulo('inventario')) && puedeVerModulo(m.key) && veModuloRestringido(m.key)) }))   // enMenu:false = pestaña de otro módulo (Vehículos → Inventario)   // soloMiembros (COMPITE): solo usuarios del área
      .filter(a => a.modulos.length));
    // Si entra a un módulo que no puede ver (link, F5 o le quitaron el acceso) → Inicio
    watch([currentTab, usuarioActivo], ([t, u]) => { if (u && (!puedeVerModulo(t) || (['mecPanel', 'choferPanel'].includes(t) && !esSupervisorMec.value) || (t === 'calcArriendo' && !esAdminGeneral.value) || !veModuloRestringido(t))) currentTab.value = 'inicio'; }, { immediate: true });
    const cerrarVistaApp = () => { vistaAppForzada.value = false; };
    const switchTab = (tab) => { if (!puedeVerModulo(tab) || !veModuloRestringido(tab)) return; currentTab.value = tab; menuAbierto.value = false; };
    // "Salir" apretado a mano: deja de avisar las tareas en este navegador
    const salir = () => { borrarCacheAvisos(); logout(); };
    const esTotem = computed(() => esTotemDe(usuarioActivo.value));
    iniciarMotorAvisos();   // Mis Tareas: campana, notificaciones de Windows, sonido

    const onKey = (e) => { if (e.key === 'Escape') menuAbierto.value = false; };
    window.addEventListener('keydown', onKey);
    onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

    // Los datos solo se pueden leer con sesión iniciada (RLS): se cargan al entrar o al recuperar la sesión
    watch(usuarioActivo, async (u, antes) => {
      if (u && !antes) {
        await cargarUsuariosDesdeSupabase();
        await cargarDatosDesdeSupabase();
        // Taller: aviso en el menú de las inspecciones esperando OT
        if (puedeVerModulo('progReparacion')) cargarProblemas();
        // Áreas: lugares nuevos escritos por choferes
        if (puedeVerModulo('areas')) cargarLugaresNuevos();
        // Repuestos y compras: pedidos pendientes (taller + CRTG)
        if (puedeVerModulo('pedidaRepuestos')) cargarPedidos();
        // Equipos: cambios de estado hechos por técnicos sin revisar (2026-11-30)
        if (puedeVerModulo('cambiosEstado')) cargarCambiosEstado();
      }
    });

    watch(usuarioActivo, (u) => { if (u) abrirDocPedido(); }, { immediate: true });
    onMounted(async () => {
      cargarConfiguracionGuardada();
      await restaurarSesion();   // si se actualizó la página con sesión vigente, se mantiene y vuelve a la misma pestaña
    });

    return {
      volver, puedeVolver, destinoVolver,
      gruposDeArea, veModuloRestringido, cargoDe, usuarioActivo, restaurandoSesion, isAdmin, isSubadmin, esAdminGeneral, puedeEditar, currentTab, config, areas: areasVisibles, switchTab,
      generandoDoc, menuAbierto, areaActual, moduloActual, enOperaciones, areasAbiertas, logout, salir, esTotem, headerStyle, esModoMecanico, esSupervisorMec, vistaAppForzada, cerrarVistaApp, logoSrc, onLogoError, abrirFormularioNuevaMantencion,
      abrirCambioClave, showPerfilEquipoModal, showModalNuevoEquipo, showFormMantencionModal, showModalMovimiento, showModalPrograma, showModalAsignarEquipo
    };
  }
});

// 2026-11-24 (decisión usuario): los botones de EXPORTAR a Excel solo los ve el Admin general.
// Disponible en todas las plantillas como $adminGeneral (ej. <button v-if="$adminGeneral" ...>).
Object.defineProperty(app.config.globalProperties, '$adminGeneral', { get: () => esAdminGeneral.value });
app.component('LoginView', LoginView);
app.component('DashboardView', DashboardView);
app.component('InventarioView', InventarioView);
app.component('ProgramasView', ProgramasView);
app.component('ReparacionView', ReparacionView);   // Programas Reparación: pestañas Taller (naves) | Programas y Gantt
app.component('TallerView', TallerView);
app.component('FirmaPad', FirmaPad);
app.component('PorFirmar', PorFirmar);   // firma dibujada con mouse / touch (OT)
app.component('MovimientosView', MovimientosView);
app.component('HistorialView', HistorialView);
app.component('AceitesView', AceitesView);
app.component('ConfiguracionView', ConfiguracionView);
app.component('FormatosView', FormatosView);
app.component('DocumentosGeneralesView', DocumentosGeneralesView);
app.component('CalculadoraArriendoView', CalculadoraArriendoView);
app.component('PanelTv', PanelTv);
app.component('CompiteView', CompiteView);
app.component('RutasView', RutasView);
app.component('ContratosView', ContratosView);
app.component('EntradasSalidasView', EntradasSalidasView);
app.component('SigemaRestantes', SigemaRestantes);
app.component('ComprasActivos', ComprasActivos);
app.component('CambiosEstado', CambiosEstado);
app.component('FiltrosView', FiltrosView);
app.component('BodegaView', BodegaView);
app.component('MinutasView', MinutasView);
app.component('OtView', OtView);
app.component('OcView', OcView);
app.component('VehiculosView', VehiculosView);
app.component('CostosView', CostosView);
app.component('RecordatoriosView', RecordatoriosView);
app.component('MotoresView', MotoresView);
app.component('MecanicoApp', MecanicoApp);
app.component('TotemView', TotemView);
app.component('InstalarApp', InstalarApp);     // botón Instalar app / Descargar APK (login y app mecánicos)
app.component('AvisoVersion', AvisoVersion);   // aviso de versión nueva después de un Push                   // app móvil de mecánicos
app.component('MecanicosPanelView', MecanicosPanelView);
app.component('ChoferesPanelView', ChoferesPanelView);
app.component('PedidaRepuestosView', PedidaRepuestosView);
app.component('IndicadoresView', IndicadoresView);     // Mecánicos → intervenciones y firmas (supervisor)                   // Programa Reparación Motores (proveedores externos)       // Mis Tareas (recordatorio personal)
app.component('TareaItem', TareaItem);
app.component('RecordatoriosCampana', RecordatoriosCampana); // campana del encabezado
app.component('RecordatoriosAvisos', RecordatoriosAvisos);   // avisos + resumen al entrar + Nueva tarea         // Operaciones → Costos de Mantención
app.component('CausasProbables', CausasProbables);   // causas probables por pieza (core/conocimiento-fallas.js)
app.component('FallasView', FallasView);         // Operaciones → Análisis de Fallas
app.component('TablaHistorial', TablaHistorial); // tabla compacta del Historial (módulo Historial y Perfil)   // Operaciones → Vehículos (AFI = patente XXXX-XX)
app.component('EppView', EppView);   // Seguridad → Control Entrega EPP
app.component('RiesgosFatalidad', RiesgosFatalidad);
app.component('RiesgosRf', RiesgosRf);   // Seguridad → 31 Riesgos de Fatalidad   // Seguridad → Riesgos de fatalidad (Codelco)
app.component('AreasView', AreasView);
app.component('SelectorLocacion', SelectorLocacion);   // Empresa → Área → Locación (Perfil, Movimientos, Áreas)
app.component('InicioView', InicioView);                   // Bienvenida (primera pantalla)
app.component('EnConstruccionView', EnConstruccionView);   // Ventas / Seguridad / RRHH (pendientes)
app.component('DocumentosCarpeta', DocumentosCarpeta);   // carpeta de documentos reutilizable (Formatos y Ficha Técnica)
app.component('PerfilEquipo', PerfilEquipo);
app.component('ModalNuevoEquipo', ModalNuevoEquipo);
app.component('FormMantencion', FormMantencion);
app.component('ModalMovimiento', ModalMovimiento);
app.component('ModalPrograma', ModalPrograma);
app.component('ModalAsignarEquipo', ModalAsignarEquipo);
app.component('BajaEquipo', BajaEquipo);
app.component('CambiarClave', CambiarClave);

app.mount('#app');
