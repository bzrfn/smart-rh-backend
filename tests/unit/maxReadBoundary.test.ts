jest.mock('../../src/config/db.js', () => ({ pool: { query: jest.fn() } }));
import { pool } from '../../src/config/db.js';
import { responderChatbotConDatos } from '../../src/modules/chatbot/chatbot.service.js';
import { runMaxTurn, type MaxState } from '../../src/modules/chatbot/max.support-flow.js';
import { buildMaxIntentMessage } from '../../src/modules/chatbot/max.context.js';

const query = pool.query as jest.Mock;
const user = { id: 42, nombre: 'Ana', apellido: 'Ejemplo', correo: 'ana@example.invalid', role: 'empleado', activo: 1, dias_vacaciones_disponibles: 9 };
const sqlOf = (q: any) => typeof q === 'string' ? q : q.sql;
let modules: string[];
function fixture() {
  query.mockImplementation(async (q: any) => {
    const sql = sqlOf(q);
    if (/FROM usuarios u/.test(sql)) return [[user]];
    if (/FROM usuario_modulos/.test(sql)) return [modules.map(modulo => ({ modulo, habilitado: 1 }))];
    if (/FROM nominas/.test(sql)) return [[{ id: 1, total: 15000, estado: 'pendiente', periodo_inicio: '2026-12-01', periodo_fin: '2026-12-15' }]];
    if (/FROM contratos/.test(sql)) return [[{ id: 1, salario_base: 17000, tipo_contrato: 'Indeterminado', estado: 'activo' }]];
    if (/FROM vacaciones|FROM asistencias|FROM incapacidades/.test(sql)) return [[]];
    throw new Error('Unexpected table');
  });
}
const ask = (mensaje: string, role = 'empleado', historial: any[] = []) => responderChatbotConDatos({ role, usuarioId: 42, canal: 'mobile', mensaje, historial });
describe('Max: datos autorizados, foco y fallos de lectura', () => {
  beforeEach(() => { query.mockReset(); modules = ['nomina', 'contratos', 'vacaciones', 'asistencia']; fixture(); });
  it.each(['Dame la nómina del empleado id 42', 'Consulta mi última nómina'])('consulta únicamente el módulo solicitado: %s', async prompt => {
    const r = await ask(prompt);
    expect(r.intent).toBe('consulta_empleado_nomina'); expect(r.pasos.join(' ')).toMatch(/15,000/);
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls.some(([q]) => /FROM contratos|FROM incapacidades|FROM asistencias|FROM vacaciones/.test(sqlOf(q)))).toBe(false);
    expect(query.mock.calls.every(([q]) => q.timeout === 8000)).toBe(true);
  });
  it.each(['nomina', 'contratos', 'vacaciones', 'asistencia'])('no consulta %s sin permiso vigente', async module => {
    modules = modules.filter(m => m !== module);
    const prompt = `Consulta ${module === 'contratos' ? 'contrato' : module} del empleado id 42`;
    const r = await ask(prompt);
    expect(r.intent).toBe('consulta_modulo_restringido'); expect(query).toHaveBeenCalledTimes(2);
    expect(r.pasos.join(' ')).not.toMatch(/15,000|17,000/);
  });
  it('sin permisos tampoco entrega datos económicos en el resumen general', async () => {
    modules = [];
    const r = await ask('Dame los datos del empleado id 42');
    expect(r.pasos.join(' ')).not.toMatch(/salario|15,000|17,000|disponibles: 9/i);
    expect(r.pasos.join(' ')).toMatch(/no se consultaron/i);
    expect(query.mock.calls.some(([q]) => /FROM nominas|FROM contratos/.test(sqlOf(q)))).toBe(false);
  });
  it.each(['empleado', 'usuario', 'tecnico'])('rechaza consultar otro ID desde %s sin buscarlo', async role => {
    const r = await ask('Dame la nómina del empleado id 99', role);
    expect(r.intent).toBe('consulta_tercero_restringida'); expect(query).not.toHaveBeenCalled();
  });
  it('un correo ajeno no se sustituye silenciosamente por la nómina propia', async () => {
    const r = await ask('Dame la nómina de otra@example.invalid');
    expect(r.intent).toBe('consulta_tercero_restringida'); expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual([42]);
  });
  it('el administrador conserva el alcance autorizado aunque el empleado no tenga habilitado el módulo', async () => {
    modules = [];
    const r = await ask('Dame la nómina del empleado id 42', 'admin');
    expect(r.intent).toBe('consulta_empleado_nomina'); expect(r.pasos.join(' ')).toMatch(/15,000/);
  });
  it('una falla SQL no se transforma en una lista vacía ni en una respuesta de éxito', async () => {
    query.mockRejectedValue(new Error('private database connection details'));
    await expect(ask('Dame el contrato del empleado id 42')).rejects.toMatchObject({ statusCode: 503 });
    await expect(ask('Dame el contrato del empleado id 42')).rejects.not.toThrow('private database');
  });
  it('revalida permisos de lectura al repetir un mensaje ya confirmado', async () => {
    const state: MaxState = { history: [] };
    const message = 'Dame la nómina del empleado id 42';
    const tools = { respond: async () => ask(message), create: jest.fn(), get: jest.fn() };
    await runMaxTurn({ mensaje: message, usuarioId: 42, role: 'empleado', canal: 'mobile', requestId: 'same' }, state, tools);
    modules = [];
    const r = await runMaxTurn({ mensaje: message, usuarioId: 42, role: 'empleado', canal: 'mobile', requestId: 'same' }, state, tools);
    expect(r.respuesta.intent).toBe('consulta_modulo_restringido');
  });
  it('un identificador nuevo reemplaza al anterior aunque el historial incluya texto de otro usuario', () => {
    const context = buildMaxIntentMessage('id 55', [{ author: 'user', text: 'Dame la nómina del empleado id 42' }, { author: 'assistant', text: 'Empleado id 999' }]);
    expect(context).toMatch(/id 55/); expect(context).not.toMatch(/id 42|999/);
  });
  it('conserva la persona para un seguimiento concreto de otro módulo', () => {
    const context = buildMaxIntentMessage('y su contrato', [{ author: 'user', text: 'Dame la nómina del empleado id 42' }]);
    expect(context).toMatch(/contrato.*id 42/);
  });
});
