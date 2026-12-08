import { buildReportDetails } from '../../src/modules/analytics/reportDetails.js';
describe('Administrative report detail projection', () => {
  const users = Array.from({ length: 509 }, (_, i) => ({
    id: i + 1,
    nombre: 'Persona',
    apellido: String(i + 1),
    correo: `demo${i + 1}@example.invalid`,
    rol: 'empleado',
    activo: 1,
    foto_perfil_url: i >= 7 ? '/uploads/private.png' : null,
    password_hash: 'NEVER_EXPORT',
    token: 'NEVER_EXPORT',
    curp: 'NEVER_EXPORT',
  }));
  test('projects every identity and the exact seven missing photos from the source rows', () => {
    const result = buildReportDetails({ usuarios: users, nominas: [], vacaciones: [] });
    expect(result.usuarios).toHaveLength(509);
    expect(result.usuarios.filter((u) => !u.con_foto).map((u) => u.usuario_id)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(JSON.stringify(result)).not.toMatch(/NEVER_EXPORT|password_hash|private.png|curp/);
  });
  test('joins record ownership and preserves dates, amounts and source statuses without exposing private files', () => {
    const result = buildReportDetails({
      usuarios: users,
      nominas: [
        {
          id: 50,
          usuario_id: 509,
          total: '321.45',
          salario_base: '300',
          bonos: '25',
          deducciones: '3.55',
          estado: 'pendiente',
          periodo_inicio: '2026-11-01',
          periodo_fin: '2026-11-30',
          recibo_url: 'NEVER_EXPORT',
        },
      ],
      vacaciones: [
        {
          id: 6,
          usuario_id: 1,
          estado: 'rechazada',
          dias_solicitados: 4,
          fecha_inicio: new Date('2026-12-01T00:00:00Z'),
        },
      ],
      asistencias: [
        {
          id: 8,
          usuario_id: 1,
          fecha: '2026-12-01',
          estado: 'INVALIDA_PENDIENTE_REVISION',
          qr_token: 'NEVER_EXPORT',
        },
      ],
    });
    expect(result.nominas[0]).toMatchObject({
      usuario_id: 509,
      empleado: 'Persona 509',
      total: 321.45,
      estado: 'pendiente',
    });
    expect(result.vacaciones[0].fecha_inicio).toBe('2026-12-01');
    expect(result.asistencias[0].estado).toBe('INVALIDA_PENDIENTE_REVISION');
    expect(JSON.stringify(result)).not.toContain('NEVER_EXPORT');
  });
});
