// =====================================================================
// FORMATOS · Pantalla principal (Área → Norma ISO → documentos)
// =====================================================================
import template from './formatos.template.js';
import { comunes } from '../../core/comunes.js';
import * as S from './formatos.service.js';
import DocumentosCarpeta from './documentos-carpeta.view.js';
import { descargarFormatoVacio } from '../mecanicos/mecanicos.service.js';
import { PAUTAS_FORMATO, descargarPautaVacia, generandoPauta } from './pautas-formato.js';   // 2026-12-15

export default {
  name: 'FormatosView',
  components: { DocumentosCarpeta },
  template,
  setup() {
    return { ...comunes(), ...S, descargarFormatoVacio, PAUTAS_FORMATO, descargarPautaVacia, generandoPauta };
  }
};
