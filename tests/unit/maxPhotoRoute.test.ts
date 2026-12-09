jest.mock('../../src/config/db.js', () => ({ pool: { query: jest.fn() } }));
jest.mock('../../src/middlewares/authJwt.js', () => ({ authJwt: (req: any, _res: any, next: any) => {
  const value = req.headers.authorization;
  if (!['fixture-admin','fixture-empleado','fixture-tecnico'].includes(value)) return next(Object.assign(new Error('Unauthorized'), { statusCode: 401 }));
  req.auth = { userId: 42, role: value.slice('fixture-'.length) }; next();
} }));
import express from 'express';
import request from 'supertest';
import { pool } from '../../src/config/db.js';
import { chatbotRoutes } from '../../src/modules/chatbot/chatbot.routes.js';
import { descargarPersonasSinFotoController } from '../../src/modules/chatbot/chatbot.controller.js';
const query = pool.query as jest.Mock;
const app = express(); app.use('/chatbot', chatbotRoutes);
app.use((error: any, _req: any, res: any, _next: any) => res.status(error.statusCode || 500).json({ ok: false, message: error.message }));
const url = '/chatbot/reportes/personas-sin-foto.pdf';
describe('Max: descarga PDF autenticada y administrativa', () => {
  beforeEach(() => { query.mockReset(); query.mockResolvedValue([[{ id: 1, nombre: 'Ana', apellido: 'Ejemplo', activo: 1, rol: 'Empleado', correo: 'ana@example.invalid' }]]); });
  it.each([undefined,'invalid','fixture-empleado','fixture-tecnico'])('rechaza el acceso %p antes de consultar personas', async token => {
    const r = token ? await request(app).get(url).set('Authorization',token) : await request(app).get(url);
    expect(r.status).toBe(token?.startsWith('fixture-') ? 403 : 401); expect(query).not.toHaveBeenCalled();
  });
  it('descarga un PDF privado completo y conserva los filtros admitidos', async () => {
    const r = await request(app).get(url+'?estado=inactivos&rol=empleados').set('Authorization','fixture-admin');
    expect(r.status).toBe(200); expect(r.headers['content-type']).toMatch(/application\/pdf/);
    expect(r.headers['cache-control']).toBe('private, no-store'); expect(r.headers['content-disposition']).toMatch(/inactivos_empleados/);
    expect(Buffer.from(r.body).subarray(0,5).toString()).toBe('%PDF-'); expect(query.mock.calls[0][1]).toEqual([1,'empleado','empleada']);
  });
  it.each(['?estado=activos%20OR%201=1','?rol=admin','?usuarioId=1','?estado=activos&estado=inactivos'])('rechaza un filtro inválido antes del SQL: %s', async filter => {
    expect((await request(app).get(url+filter).set('Authorization','fixture-admin')).status).toBe(400); expect(query).not.toHaveBeenCalled();
  });
  it('el controlador también exige administrador si se invoca sin el middleware de rol', async () => {
    const next = jest.fn();
    await descargarPersonasSinFotoController({ auth: {userId:42,role:'empleado'},query:{} } as any,{} as any,next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({statusCode:403})); expect(query).not.toHaveBeenCalled();
  });
  it('una falla no entrega un archivo vacío ni información del driver', async () => {
    query.mockRejectedValueOnce(new Error('private-driver-details'));
    const r = await request(app).get(url).set('Authorization','fixture-admin');
    expect(r.status).toBe(503); expect(r.headers['content-type']).not.toMatch(/pdf/); expect(JSON.stringify(r.body)).not.toMatch(/private-driver/);
  });
});
