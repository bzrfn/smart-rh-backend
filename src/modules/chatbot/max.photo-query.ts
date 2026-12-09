import { AppError } from '../../utils/AppError.js';
import type { ChatbotMessageContext } from './chatbot.types.js';
export type PhotoReportFilter = { estado: 'todos' | 'activos' | 'inactivos'; rol: 'todos' | 'empleados' };
const normalize = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[¿?¡!.,;]/g, '').replace(/\s+/g, ' ').trim();
const mentionsPhotoList = (v: string) => !/(?:subir|cambiar|editar|guardar).{0,20}(?:mi |la )?foto|\bmi foto\b/.test(v) &&
  /\bsin (?:foto(?:s)?|fotografia(?:s)?)\b|(?:no tienen|no cuentan con|les falta|les faltan).{0,20}(?:foto|fotografia)|faltan.{0,18}(?:fotos|fotografias)/.test(v);
const continuation = /^(?:y )?(?:quienes son|cuales son|dame (?:los )?nombres|(?:muestra|dame) (?:el )?listado|listado completo|(?:el |(?:descargar|descarga|dame) (?:el )?)?pdf|exporta(?:r)?(?:lo| el listado)?|actualiza(?:r)?(?: el listado| la consulta| personas sin foto)?|solo (?:los |las )?(?:activos|inactivos|empleados)|(?:los |las )?(?:activos|inactivos)|todos|todas)$/;

function withFilters(message: string, current: PhotoReportFilter): PhotoReportFilter {
  const activos = /\bactiv[oa]s?\b/.test(message), inactivos = /\binactiv[oa]s?\b/.test(message);
  return {
    estado: activos === inactivos ? (/\b(?:todos|todas)\b/.test(message) ? 'todos' : current.estado) : inactivos ? 'inactivos' : 'activos',
    rol: /(?:solo|unicamente|rol)\s+(?:los\s+|las\s+)?emplead[oa]s?\b/.test(message) ? 'empleados' : /todos los roles|todas las cuentas/.test(message) ? 'todos' : current.rol,
  };
}
export function resolveMissingPhotoQuery(message: string, history: ChatbotMessageContext[] = []): PhotoReportFilter | null {
  let query: PhotoReportFilter | null = null;
  for (const text of [...history.filter(m => m.author === 'user').slice(-8).map(m => m.text || ''), message]) {
    const s = normalize(text);
    if (/no (?:quiero|necesito|busco|muestres|consultes).{0,30}(?:sin foto|sin fotografia)/.test(s)) query = null;
    else if (mentionsPhotoList(s)) query = withFilters(s, /^actualiz/.test(s) && query ? query : { estado: 'todos', rol: 'todos' });
    else if (query && continuation.test(s)) query = withFilters(s, query);
    else query = null;
  }
  return query;
}
export function validatePhotoFilter(value: Record<string, unknown> = {}): PhotoReportFilter {
  if (Object.keys(value).some(k => !['estado', 'rol'].includes(k))) throw new AppError('Filtro de reporte no válido.', 400);
  const estado = value.estado ?? 'todos', rol = value.rol ?? 'todos';
  if (!['todos', 'activos', 'inactivos'].includes(estado as string) || !['todos', 'empleados'].includes(rol as string)) throw new AppError('Filtro de reporte no válido.', 400);
  return { estado, rol } as PhotoReportFilter;
}
