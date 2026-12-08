jest.mock('../../src/config/db.js', () => ({ pool: { query: jest.fn() } }));
import { runMaxTurn, type MaxState } from '../../src/modules/chatbot/max.support-flow.js';
import { responderChatbotConDatos } from '../../src/modules/chatbot/chatbot.service.js';
import { redactMaxSecrets } from '../../src/modules/chatbot/max.redaction.js';

function conversation() {
  const state: MaxState = { history: [] };
  const tools = { create: jest.fn(async () => ({ _id: '6ac3e3c9b0f9047825cd714a', estado: 'abierto', titulo: 'Prueba' })),
    get: jest.fn(), respond: async (historial: any[]) => responderChatbotConDatos({ mensaje: current, historial, role: 'admin', usuarioId: 1, canal: 'web' }) };
  let current = '', sequence = 0;
  const send = (mensaje: string) => { current = mensaje; return runMaxTurn({ mensaje, usuarioId: 1, role: 'admin', canal: 'web', requestId: `r${++sequence}` }, state, tools); };
  return { state, tools, send };
}
describe('Max: conversación sin efectos implícitos', () => {
  it.each(['Gracias', 'Listo', 'Perfecto', 'Ok', 'De acuerdo', 'Hola', 'Nómina', 'Vacaciones', 'Cómo descargo una gráfica en PDF', 'Explícame el índice preventivo'])('no modifica ni crea el ticket por decir: %s', async text => {
    const h = conversation();
    await h.send('Crea un ticket con título: Prueba\nDescripción: No aparece el registro de asistencia después de actualizar.');
    const draft = structuredClone(h.state.draft);
    await h.send(text);
    expect(h.state.draft).toEqual(draft); expect(h.tools.create).not.toHaveBeenCalled();
  });
  it('permite volver al borrador y confirmar después de otra pregunta', async () => {
    const h = conversation();
    await h.send('Crear ticket con título: Prueba\nDescripción: No aparece el registro de asistencia después de actualizar.');
    await h.send('Cómo descargo la gráfica PDF');
    const created = await h.send('Sí, crear el ticket');
    expect(created.created).toBe(true); expect(h.tools.create).toHaveBeenCalledTimes(1);
  });
  it('mantiene historias y recibos acotados durante una conversación extensa', async () => {
    const h = conversation();
    for (let i = 0; i < 200; i++) await h.send(i % 2 ? 'Cómo descargar gráfica PDF' : 'Qué significa el índice preventivo');
    expect(h.state.history.length).toBeLessThanOrEqual(60); expect(h.state.receipts?.length).toBeLessThanOrEqual(8);
    expect(h.tools.create).not.toHaveBeenCalled();
  });
  it('resume el modelo cuando se lo preguntan y no sustituye la respuesta por un resumen de incidente', async () => {
    const h = conversation();
    const r = await h.send('Resume qué significa el modelo supervisado');
    expect(r.respuesta.categoria).toBe('Análisis preventivo');
    expect(r.respuesta.respuesta).toMatch(/no es una probabilidad/i);
  });
  it('mantiene aislados los estados de 100 conversaciones concurrentes', async () => {
    const chats = Array.from({ length: 100 }, conversation);
    await Promise.all(chats.map((h, i) => h.send(`Crear ticket con título: Caso ${i}\nDescripción: No aparece el documento del caso ${i} al abrir el módulo.`)));
    for (let i = 0; i < chats.length; i++) {
      expect(chats[i].state.draft?.titulo).toBe(`Caso ${i}`);
      expect(chats[i].tools.create).not.toHaveBeenCalled();
    }
  });
  it.each(['contraseña: S3cr3to123', 'password = S3cr3to123', 'código de acceso: 123456', 'api_key: ABcD123456'])('omite la credencial explícita: %s', text => {
    const r = redactMaxSecrets(text);
    expect(r).toContain('[dato omitido]'); expect(r).not.toMatch(/S3cr3to123|123456|ABcD/);
  });
  it('no borra nombres, folios ni consultas legítimas de recuperación', () => {
    const text = 'El empleado id 123456 tiene un problema. Olvidé mi contraseña y no puedo recuperar el acceso.';
    expect(redactMaxSecrets(text)).toBe(text);
    expect(redactMaxSecrets('Mi contraseña es incorrecta')).toBe('Mi contraseña es incorrecta');
  });
});
