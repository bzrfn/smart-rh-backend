jest.mock('../../src/config/db.js', () => ({ pool: { query: jest.fn() } }));
import { pool } from '../../src/config/db.js';
import { answerMissingPhotoQuery, getMissingPhotoReport } from '../../src/modules/chatbot/max.photo-report.js';
import { resolveMissingPhotoQuery, validatePhotoFilter } from '../../src/modules/chatbot/max.photo-query.js';
import { responderChatbotConDatos } from '../../src/modules/chatbot/chatbot.service.js';
import { runMaxTurn, isMaxCreateRequest, type MaxState } from '../../src/modules/chatbot/max.support-flow.js';

const query = pool.query as jest.Mock;
const all = { estado: 'todos', rol: 'todos' } as const;
const rows = (count = 7) => Array.from({ length: count }, (_, i) => ({ id: i + 11, nombre: 'Ana', apellido: `Ejemplo ${i + 1}`, correo: `ana.${i + 1}@example.invalid`, activo: i % 2, rol: 'Empleado', password_hash: 'excluded-sentinel', foto_perfil_url: 'excluded-private-url' }));
const ask = (mensaje: string, history: any[] = [], role = 'admin') => responderChatbotConDatos({ mensaje, role, usuarioId: 42, canal: 'web', historial: history });
const history = (text: string) => [{ author: 'user' as const, text }];

describe('Max: consulta real de personas sin foto', () => {
  beforeEach(() => { query.mockReset(); query.mockResolvedValue([rows()]); });
  it.each(['personas sin foto', '¿Quiénes no tienen fotografía?', 'Faltan 7 fotos, ¿quiénes son?', 'Muestra las personas sin fotografía', 'Hola Max, por favor, dame las personas sin foto'])('consulta el origen actual y devuelve nombres e IDs: %s', async prompt => {
    const r = await ask(prompt);
    expect(r.intent).toBe('consulta_personas_sin_foto'); expect(r.respuesta).toMatch(/Encontré 7 personas/);
    expect(r.pasos).toHaveLength(7); expect(r.pasos[0]).toMatch(/Ana Ejemplo 1.*ID 11/);
    expect(r.acciones[0].target).toBe('MaxPersonasSinFotoPDF:todos:todos');
    expect(query).toHaveBeenCalledTimes(1); expect(r.puede_crear_ticket).toBe(false);
    expect(JSON.stringify(r)).not.toMatch(/excluded-|Abre Datos y pulsa|no puedo deducir/);
  });
  it('no acepta la cifra escrita por el usuario como si fuera el resultado', async () => {
    query.mockResolvedValueOnce([rows(2)]);
    expect((await ask('Faltan 700 personas sin foto')).respuesta).toMatch(/Encontré 2 personas/);
  });
  it('limita la vista previa y conserva el acceso al listado completo sin prometer que mostró todos', async () => {
    query.mockResolvedValueOnce([rows(31)]);
    const r = await ask('personas sin foto'); expect(r.pasos).toHaveLength(8);
    expect(r.respuesta).toMatch(/Muestro 8 de 31/); expect(r.acciones[0].label).toMatch(/PDF/);
  });
  it('un resultado vacío confirmado no inventa nombres', async () => {
    query.mockResolvedValueOnce([[]]); const r = await ask('personas sin foto');
    expect(r.respuesta).toMatch(/No encontré personas/); expect(r.pasos).toEqual([]);
  });
  it.each(['empleado','usuario','tecnico'])('no consulta datos nominales desde %s', async role => {
    const r = await ask('personas sin foto', [], role); expect(r.intent).toBe('permiso_requerido');
    expect(r.acciones).toEqual([]); expect(query).not.toHaveBeenCalled();
  });
  it.each([0, -1, NaN, 1.5])('exige actor autenticado válido: %p', async usuarioId => {
    await expect(getMissingPhotoReport({ usuarioId, role: 'admin' }, all)).rejects.toMatchObject({ statusCode: 401 });
    expect(query).not.toHaveBeenCalled();
  });
  it('el filtro SQL coincide con la ausencia de valor usada en Datos sin seleccionar URLs o secretos', async () => {
    await ask('personas sin foto');
    const q = query.mock.calls[0][0];
    expect(q.timeout).toBe(8000); expect(q.sql).toMatch(/OCTET_LENGTH\(u.foto_perfil_url\) = 0/);
    expect(q.sql.split('FROM')[0]).not.toMatch(/foto_perfil_url|password|token|\*/);
    expect(q.sql).not.toMatch(/UPDATE|DELETE|INSERT/i); expect(query.mock.calls[0][1]).toEqual([]);
  });
  it.each([['solo activos', '=', 'activos'], ['solo inactivos', '<>', 'inactivos']])('conserva %s en la consulta y en el PDF', async (follow, operator, state) => {
    const r = await ask(follow, history('personas sin foto'));
    expect(query.mock.calls[0][0].sql).toContain(`COALESCE(u.activo, 0) ${operator} ?`);
    expect(query.mock.calls[0][1]).toEqual([1]); expect(r.acciones[0].target).toBe(`MaxPersonasSinFotoPDF:${state}:todos`);
  });
  it('permite limitar explícitamente el rol sin interpolar texto del usuario en SQL', async () => {
    const r = await ask('Solo empleados', history('personas sin foto'));
    expect(query.mock.calls[0][1]).toEqual(['empleado', 'empleada']);
    expect(r.acciones[0].target).toBe('MaxPersonasSinFotoPDF:todos:empleados');
  });
  it('reconsulta al actualizar y conserva los filtros del hilo vigente', async () => {
    const h = [...history('personas sin foto'), ...history('solo inactivos')];
    const r = await ask('Actualizar personas sin foto', h);
    expect(r.acciones[0].target).toBe('MaxPersonasSinFotoPDF:inactivos:todos');
  });
  it('no transforma una falla de SQL en cero resultados ni publica el mensaje del driver', async () => {
    query.mockRejectedValueOnce(new Error('private-host-details'));
    await expect(ask('personas sin foto')).rejects.toMatchObject({ statusCode: 503 });
  });
  it('rechaza resultados no confirmados, identidades duplicadas y desbordamiento', async () => {
    for (const result of [null, [{ id: 0 }], [rows(1)[0], rows(1)[0]], rows(10001)]) {
      query.mockResolvedValueOnce([result]); await expect(ask('personas sin foto')).rejects.toHaveProperty('statusCode');
    }
  });
  it('revalida la lectura aunque se repita el identificador del mensaje', async () => {
    const state: MaxState = { history: [] }, input = { mensaje: 'personas sin foto', usuarioId: 42, role: 'admin', canal: 'web', requestId: 'repeat' };
    const tools = { respond: () => ask(input.mensaje), create: jest.fn(), get: jest.fn() };
    await runMaxTurn(input, state, tools); query.mockResolvedValueOnce([[]]);
    expect((await runMaxTurn(input, state, tools)).respuesta.respuesta).toMatch(/No encontré/);
    expect(query).toHaveBeenCalledTimes(2); expect(tools.create).not.toHaveBeenCalled();
  });
  it('atiende consultas y filtros con un borrador abierto sin convertirlos en el incidente', async () => {
    const draft = { id: 'draft', titulo: 'Documento', descripcion: 'No aparece el documento al revisar el expediente.', ready: true };
    const state: MaxState = { history: history('personas sin foto'), draft: { ...draft } };
    const tools = { respond: (historial: any[]) => ask('solo inactivos', historial), create: jest.fn(), get: jest.fn() };
    const r = await runMaxTurn({ mensaje: 'solo inactivos', usuarioId: 42, role: 'admin', canal: 'web', requestId: 'filter' }, state, tools);
    expect(r.respuesta.intent).toBe('consulta_personas_sin_foto'); expect(state.draft).toEqual(draft); expect(tools.create).not.toHaveBeenCalled();
  });
  it('distingue un reporte de datos de una solicitud de ticket', () => {
    expect(isMaxCreateRequest('Genera un reporte de personas sin foto')).toBe(false);
    expect(isMaxCreateRequest('Genera un ticket porque faltan fotos de los empleados')).toBe(true);
  });
  it('no arrastra el tema después de una pregunta distinta ni utiliza texto del asistente como filtro', () => {
    expect(resolveMissingPhotoQuery('el PDF', [...history('personas sin foto'), ...history('Qué significa K-means')])).toBeNull();
    expect(resolveMissingPhotoQuery('quienes son', [{ author: 'assistant', text: 'personas sin foto' }])).toBeNull();
    expect(resolveMissingPhotoQuery('Cómo cambiar mi foto de perfil', history('personas sin foto'))).toBeNull();
  });
  it.each([{ estado: 'activos OR 1=1' }, { estado: ['activos'] }, { rol: 'admin' }, { usuarioId: '1' }, { rol: {} }])('rechaza filtros no admitidos: %p', filter => {
    expect(() => validatePhotoFilter(filter)).toThrow('Filtro');
  });
});
