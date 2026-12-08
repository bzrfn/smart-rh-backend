import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = process.argv[2];
const runId = process.argv[3] || randomUUID().replaceAll('-', '');
assert(root && path.isAbsolute(root) && /^[a-f0-9]{32}$/.test(runId), 'INVALID_ARGUMENTS');
const offline = process.argv.includes('--offline');
const requireIndexes = process.argv.includes('--require-indexes');
const canaryName = `smart_rh_max_canary_${runId}`;
let originalDatabase = process.env.MONGO_DB || 'RRHH';
const ownerToken = randomUUID();
assert(canaryName !== originalDatabase && /^smart_rh_max_canary_[a-f0-9]{32}$/.test(canaryName));
const importModule = relative => import(pathToFileURL(path.join(root, 'dist', relative)).href);
let mongoose, canaryConnected = false, phase = 'import', resultCode = 0;
try {
  const knowledge = await importModule('modules/chatbot/max.product-knowledge.js');
  assert.equal(knowledge.MAX_KNOWLEDGE_VERSION, '2026-12-08.1');
  const { responderChatbotConDatos } = await importModule('modules/chatbot/chatbot.service.js');
  const checks = [
    ['Sin foto: quiero saber quiénes son', /detalle nominal|Sin foto/],
    ['Descargar gráfica PDF', /Descargar PDF/],
    ['Qué significa la probabilidad del modelo supervisado', /no es una probabilidad|no significa/i],
    ['Cómo funciona K-means', /similitud/],
    ['Terminal QR y pantalla completa', /20 segundos/],
    ['Olvidé mi contraseña, cómo la recupero', /recuperación/],
  ];
  phase = 'knowledge';
  for (const [mensaje, expected] of checks) {
    const r = await responderChatbotConDatos({ mensaje, role: 'admin', usuarioId: 9999999, canal: 'web' });
    assert.match([r.respuesta, ...r.pasos].join(' '), expected);
    assert.equal(r.puede_crear_ticket, false);
  }
  const blocked = await responderChatbotConDatos({ mensaje: 'Descargar gráfica PDF', role: 'empleado', usuarioId: 9999999, canal: 'mobile' });
  assert.equal(blocked.intent, 'permiso_requerido');
  const { redactMaxSecrets } = await importModule('modules/chatbot/max.redaction.js');
  assert(!redactMaxSecrets('contraseña: canary-secret-value').includes('canary-secret-value'));
  console.log('MAX_CONOCIMIENTO_Y_LIMITES=OK');
  console.log('MAX_PERMISOS_OPERATIVOS=OK');
  if (!offline) {
    phase = 'connect_canary';
    const require = createRequire(path.join(root, 'package.json'));
    mongoose = require('mongoose');
    const { env } = await importModule('config/env.js');
    assert(env.mongo.uri, 'MONGO_NOT_CONFIGURED');
    originalDatabase = env.mongo.database;
    assert(canaryName !== originalDatabase, 'CANARY_DATABASE_COLLISION');
    const { responderChatbotController } = await importModule('modules/chatbot/chatbot.controller.js');
    const { MaxSessionModel, maxSessionKey, withMaxSession } = await importModule('modules/chatbot/max.session.js');
    const { SoporteTicketModel } = await importModule('modules/soporte/soporte.model.js');
    await mongoose.connect(env.mongo.uri, { dbName: canaryName, serverSelectionTimeoutMS: 8000, socketTimeoutMS: 15000, maxPoolSize: 4 });
    canaryConnected = true;
    assert.equal(mongoose.connection.db.databaseName, canaryName);
    await mongoose.connection.db.collection('_max_canary_guard').insertOne({ _id: runId, ownerToken, purpose: 'isolated-max-release-check' });
    console.log('MAX_CANARY_AISLADO=' + canaryName);
    await Promise.all(mongoose.modelNames().map(name => mongoose.model(name).init()));
    let seq = 0;
    const actor = 9999999;
    async function send(mensaje, requestId = `r${++seq}`, auth = { userId: actor, role: 'admin' }) {
      let body, failure;
      const res = { status() { return res; }, setHeader() {}, json(value) { body = value; } };
      await responderChatbotController({ auth, body: { mensaje, solicitud_id: requestId, conversacion_id: 'release-canary', canal: 'web' } }, res, error => { failure = error; });
      if (failure) throw failure;
      assert.equal(body?.ok, true);
      assert.equal(body.knowledge_version, knowledge.MAX_KNOWLEDGE_VERSION);
      return body;
    }
    phase = 'draft';
    const draft = await send('Crear ticket con título: PRUEBA AISLADA MAX\nDescripción: No aparece el documento de la demostración después de actualizar el módulo.');
    assert.equal(draft.respuesta.intent, 'ticket_borrador_listo');
    assert.equal(await SoporteTicketModel.countDocuments({ usuario_id: actor }), 0);
    await send('Cómo descargar la gráfica PDF');
    phase = 'create_retry';
    const created = await send('Sí, crear el ticket', 'confirm-once');
    assert.equal(created.respuesta.intent, 'ticket_creado');
    assert.match(created.ticket._id, /^[a-f0-9]{24}$/i);
    const retried = await send('Sí, crear el ticket', 'confirm-once');
    assert.equal(retried.ticket._id, created.ticket._id);
    assert.equal(await SoporteTicketModel.countDocuments({ usuario_id: actor }), 1);
    phase = 'live_status';
    await SoporteTicketModel.updateOne({ _id: created.ticket._id }, { $set: { estado: 'en_revision', respuesta_admin: 'Respuesta ficticia de la comprobación aislada.' } });
    const status = await send(`Consulta el estado del ticket ${created.ticket._id}`);
    assert.equal(status.ticket.estado, 'en_revision');
    assert.match(status.respuesta.pasos.join(' '), /Respuesta ficticia/);
    let denied;
    try { await send(`Consulta el estado del ticket ${created.ticket._id}`, 'other-owner', { userId: actor - 1, role: 'empleado' }); }
    catch (error) { denied = error; }
    assert.equal(denied?.statusCode, 404);
    console.log('MAX_TICKET_REAL_Y_REINTENTO=OK');
    console.log('MAX_ESTADO_Y_PROPIETARIO=OK');
    phase = 'lost_write_acknowledgement';
    const faultActor = { userId: actor - 2, role: 'admin' };
    await send('Crear ticket con título: PRUEBA REINTENTO\nDescripción: No aparece la respuesta al guardar un reporte ficticio de soporte.', 'fault-draft', faultActor);
    const originalCreate = SoporteTicketModel.create;
    let loseAcknowledgement = true;
    SoporteTicketModel.create = async function (...args) {
      const persisted = await originalCreate.apply(this, args);
      if (loseAcknowledgement) { loseAcknowledgement = false; throw new Error('CANARY_WRITE_ACK_LOST'); }
      return persisted;
    };
    try {
      let failed;
      try { await send('Sí, crear el ticket', 'fault-confirm', faultActor); } catch (error) { failed = error; }
      assert.equal(failed?.statusCode, 503);
      assert.equal(await SoporteTicketModel.countDocuments({ usuario_id: faultActor.userId }), 1);
      const recovered = await send('Sí, crear el ticket', 'fault-confirm', faultActor);
      assert.equal(recovered.respuesta.intent, 'ticket_creado');
      assert.equal(await SoporteTicketModel.countDocuments({ usuario_id: faultActor.userId }), 1);
    } finally { SoporteTicketModel.create = originalCreate; }
    console.log('MAX_PERSISTENCIA_FALLO_RECUPERADO=OK');
    phase = 'concurrency';
    const key = maxSessionKey(actor, 'admin', 'web', 'canary-lock');
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    const first = withMaxSession(key, async () => {
      entered(); await gate;
      return { respuesta: draft.respuesta, ticket: null };
    }, { usuarioId: actor, role: 'admin', canal: 'web' });
    await Promise.race([started, first.then(() => { throw new Error('LOCK_NOT_HELD'); })]);
    let locked;
    try { await withMaxSession(key, async () => ({ respuesta: draft.respuesta, ticket: null })); }
    catch (error) { locked = error; }
    finally { release(); await first; }
    assert.equal(locked?.statusCode, 409);
    console.log('MAX_CONCURRENCIA_PERSISTENTE=OK');
    phase = 'production_indexes';
    const production = mongoose.connection.getClient().db(originalDatabase);
    let indexesReady = true;
    for (const [collection, required] of [['max_conversations', ['key', 'expiresAt']], ['soporte_tickets', ['max_request_key']]]) {
      let indexes = [];
      try { indexes = await production.collection(collection).listIndexes().toArray(); }
      catch (error) { if (error.code !== 26) throw error; }
      for (const field of required) {
        if (!indexes.some(index => index.key?.[field] === 1 && (field === 'expiresAt' ? index.expireAfterSeconds === 0 : index.unique === true))) indexesReady = false;
      }
    }
    console.log('MAX_INDICES_PRODUCCION=' + (indexesReady ? 'OK' : 'PENDIENTES'));
    if (requireIndexes) assert(indexesReady, 'PRODUCTION_INDEXES_NOT_READY');
  }
} catch (error) {
  const code = String(error?.code || error?.name || 'Error').replace(/[^A-Za-z0-9_]/g, '').slice(0, 60);
  console.log(`MAX_PRUEBA_FALLO=${phase};codigo=${code}`);
  resultCode = 1;
} finally {
  if (canaryConnected) {
    try {
      assert.equal(mongoose.connection.db.databaseName, canaryName);
      assert(await mongoose.connection.db.collection('_max_canary_guard').findOne({ _id: runId, ownerToken, purpose: 'isolated-max-release-check' }));
      await mongoose.connection.db.dropDatabase();
      console.log('MAX_CANARY_RETIRADO=OK');
    } catch { console.log('MAX_CANARY_LIMPIEZA_PENDIENTE=' + canaryName); resultCode = 1; }
    await mongoose.disconnect().catch(() => {});
  }
  try { const { pool } = await importModule('config/db.js'); await pool.end(); } catch {}
}
if (resultCode === 0) console.log('MAX_VERIFICACION=' + (offline ? 'LOCAL_SIN_SERVICIOS_OK' : 'CONVERSACION_PERSISTENCIA_OK'));
process.exit(resultCode);
