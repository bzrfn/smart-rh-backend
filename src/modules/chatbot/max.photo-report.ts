import { resolveMissingPhotoQuery, validatePhotoFilter, type PhotoReportFilter } from './max.photo-query.js';
export { validatePhotoFilter } from './max.photo-query.js';
import { pool } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { buildMaxResponse } from './max.response.js';
import type { ChatbotChannel, ChatbotMessageContext, ChatbotRole } from './chatbot.types.js';

export type MissingPhotoPerson = { id: number; nombre: string; correo: string; estado: 'Activa' | 'Inactiva'; rol: string };
export type MissingPhotoReport = { generado: string; alcance: string; filtro: PhotoReportFilter; personas: MissingPhotoPerson[] };
const MAX_ROWS = 10000;
const clean = (v: unknown) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
export async function getMissingPhotoReport(actor: { usuarioId: number; role: string }, filter: PhotoReportFilter): Promise<MissingPhotoReport> {
  if (!Number.isSafeInteger(actor.usuarioId) || actor.usuarioId <= 0) throw new AppError('Usuario no autenticado.', 401);
  if (actor.role !== 'admin') throw new AppError('El listado de personas requiere una sesión administrativa.', 403);
  const filtro = validatePhotoFilter(filter);
  // Same population and Boolean-photo semantics as Datos: all registered accounts unless explicitly filtered.
  const where = ['(u.foto_perfil_url IS NULL OR OCTET_LENGTH(u.foto_perfil_url) = 0)'];
  const params: Array<number | string> = [];
  if (filtro.estado !== 'todos') { where.push(`COALESCE(u.activo, 0) ${filtro.estado === 'activos' ? '=' : '<>'} ?`); params.push(1); }
  if (filtro.rol === 'empleados') { where.push('LOWER(TRIM(r.nombre)) IN (?, ?)'); params.push('empleado', 'empleada'); }
  let rows: any;
  try {
    [rows] = await pool.query({ timeout: 8000, sql: `SELECT u.id, u.nombre, u.apellido, u.correo, u.activo,
      COALESCE(NULLIF(TRIM(r.nombre), ''), CONCAT('Rol ', u.rol_id)) AS rol
      FROM usuarios u LEFT JOIN roles r ON r.id = u.rol_id
      WHERE ${where.join(' AND ')} ORDER BY u.nombre ASC, u.apellido ASC, u.id ASC LIMIT 10001` }, params);
  } catch { throw new AppError('No pude consultar las personas sin foto. Reintenta cuando el servicio esté disponible.', 503); }
  if (!Array.isArray(rows)) throw new AppError('No pude confirmar el listado de personas sin foto.', 503);
  if (rows.length > MAX_ROWS) throw new AppError('El listado supera el límite de esta consulta. Usa Reportes y Datos para revisar un alcance menor.', 413);
  const seen = new Set<number>();
  const personas: MissingPhotoPerson[] = rows.map((row: any) => {
    const id = Number(row.id);
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) throw new AppError('No pude confirmar las identidades del listado.', 503);
    seen.add(id);
    return { id, nombre: clean([row.nombre, row.apellido].filter(Boolean).join(' ')) || `Cuenta ${id}`,
      correo: clean(row.correo), estado: Number(row.activo) === 1 ? 'Activa' : 'Inactiva', rol: clean(row.rol) || 'No registrado' };
  });
  return { generado: new Date().toISOString(), filtro, personas,
    alcance: `Cuentas registradas de Datos; estado: ${filtro.estado}; ${filtro.rol === 'todos' ? 'todos los roles' : 'rol Empleado'}.` };
}
export async function answerMissingPhotoQuery(input: { mensaje: string; historial?: ChatbotMessageContext[]; role: ChatbotRole; usuarioId?: number | null; canal: ChatbotChannel }) {
  const filtro = resolveMissingPhotoQuery(input.mensaje, input.historial);
  if (!filtro) return null;
  if (input.role !== 'admin') return buildMaxResponse({ categoria: 'Permisos', titulo: 'Listado administrativo', intent: 'permiso_requerido', confianza: 'alta',
    respuesta: 'El listado de otras personas requiere una sesión administrativa.', sugerencias: ['Mi foto de perfil'] });
  const report = await getMissingPhotoReport({ usuarioId: Number(input.usuarioId), role: input.role }, filtro);
  const count = report.personas.length;
  const preview = report.personas.slice(0, 8).map(p => `${p.nombre} · ID ${p.id} · ${p.estado}`);
  const when = new Date(report.generado).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', hour12: false });
  return buildMaxResponse({ categoria: 'Reportes y Datos', titulo: 'Personas sin foto', intent: 'consulta_personas_sin_foto', confianza: 'alta',
    respuesta: `${count ? `Encontré ${count} ${count === 1 ? 'persona sin foto' : 'personas sin foto'}.` : 'No encontré personas sin foto.'} ${report.alcance} Consulta: ${when} (Ciudad de México).${count > preview.length ? ` Muestro ${preview.length} de ${count}; el PDF incluye el listado completo.` : ''}`,
    pasos: [...preview, ...(input.canal === 'mobile' ? ['El PDF actualizado está disponible en Max desde el portal web.'] : [])],
    acciones: [{ label: 'Descargar PDF actualizado', target: `MaxPersonasSinFotoPDF:${filtro.estado}:${filtro.rol}`, scope: 'web' }, { label: 'Ver Datos', target: '/portal/etl', scope: 'web' }],
    sugerencias: ['Actualizar personas sin foto'] });
}
