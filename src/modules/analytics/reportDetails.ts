type Row = Record<string, any>;

function number(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}
function date(value: unknown) {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

// Explicit projection: never serialize SQL rows, password hashes, tokens or document URLs.
export function buildReportDetails(input: {
  usuarios: Row[];
  nominas: Row[];
  vacaciones: Row[];
  asistencias?: Row[];
  contratos?: Row[];
}) {
  const people = new Map(input.usuarios.map((u) => [number(u.id), u]));
  function owner(row: Row) {
    const id = number(row.usuario_id ?? row.id_usuario ?? row.user_id ?? row.empleado_id);
    const u = people.get(id);
    return {
      usuario_id: id,
      empleado: u ? `${u.nombre || ''} ${u.apellido || ''}`.trim() : `Usuario ${id}`,
      correo: String(u?.correo || ''),
    };
  }
  return {
    usuarios: input.usuarios.map((u) => ({
      usuario_id: number(u.id),
      empleado: `${u.nombre || ''} ${u.apellido || ''}`.trim(),
      correo: String(u.correo || ''),
      rol: String(u.rol_nombre ?? u.rol ?? u.role ?? ''),
      activo: number(u.activo),
      con_foto: Boolean(u.foto_perfil_url),
      vacaciones_disponibles: number(u.dias_vacaciones_disponibles),
    })),
    nominas: input.nominas.map((r) => ({
      id: number(r.id),
      ...owner(r),
      estado: String(r.estado || ''),
      periodo_inicio: date(r.periodo_inicio),
      periodo_fin: date(r.periodo_fin),
      salario_base: number(r.salario_base),
      bonos: number(r.bonos),
      deducciones: number(r.deducciones),
      total: number(r.total),
    })),
    vacaciones: input.vacaciones.map((r) => ({
      id: number(r.id),
      ...owner(r),
      estado: String(r.estado || ''),
      fecha_inicio: date(r.fecha_inicio),
      fecha_fin: date(r.fecha_fin),
      dias_solicitados: number(r.dias_solicitados),
    })),
    asistencias: (input.asistencias || []).map((r) => ({
      id: number(r.id),
      ...owner(r),
      fecha: date(r.fecha),
      estado: String(r.estado || ''),
    })),
    contratos: (input.contratos || []).map((r) => ({
      id: number(r.id),
      ...owner(r),
      estado: String(r.estado || ''),
      fecha_inicio: date(r.fecha_inicio),
      fecha_fin: date(r.fecha_fin),
      salario_base: number(r.salario_base),
    })),
  };
}
