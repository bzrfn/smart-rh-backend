import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
const settings = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, connectTimeout: 8000 };
assert(process.env.MAX_REPORT_CI === 'isolated-loopback-only' && settings.host === '127.0.0.1' && settings.database === 'smart_rh_ci' && Number.isSafeInteger(settings.port) && settings.port >= 1 && settings.port <= 65535, 'CI_SCOPE_REQUIRED');
let connection, pool;
const created = [];
let code = 0;
try {
  connection = await mysql.createConnection(settings);
  await connection.query('CREATE TABLE roles (id INT PRIMARY KEY, nombre VARCHAR(60))'); created.push('roles');
  await connection.query('CREATE TABLE usuarios (id INT PRIMARY KEY, nombre VARCHAR(120), apellido VARCHAR(120), correo VARCHAR(255), activo INT, rol_id INT, foto_perfil_url VARCHAR(500), password_hash VARCHAR(100))'); created.push('usuarios');
  await connection.query('INSERT INTO roles VALUES (1, ?), (2, ?)', ['Admin', 'Empleado']);
  const fixture = [
    [1,'Ana','Ejemplo','ana@example.invalid',1,1,null,'excluded-sentinel'],
    [2,'Luis','Ejemplo','luis@example.invalid',0,2,'','excluded-sentinel'],
    [3,'Con','Foto','con@example.invalid',1,2,'https://example.invalid/p.jpg','excluded-sentinel'],
    [4,'Espacio','Registrado','space@example.invalid',1,2,' ','excluded-sentinel'],
    [5,'María','Álvarez','maria@example.invalid',1,2,'','excluded-sentinel'],
    [6,'Texto','Cero','zero@example.invalid',1,2,'0','excluded-sentinel'],
    [7,'Rol','Desconocido','role@example.invalid',0,999,null,'excluded-sentinel'],
  ];
  await connection.query('INSERT INTO usuarios VALUES ?', [fixture]);
  ({ pool } = await import('../../dist/config/db.js'));
  const { getMissingPhotoReport } = await import('../../dist/modules/chatbot/max.photo-report.js');
  const actor = { usuarioId: 42, role: 'admin' };
  for (const [filter, expected] of [
    [{ estado:'todos',rol:'todos' }, [1,2,5,7]],
    [{ estado:'activos',rol:'todos' }, [1,5]],
    [{ estado:'inactivos',rol:'todos' }, [2,7]],
    [{ estado:'todos',rol:'empleados' }, [2,5]],
    [{ estado:'activos',rol:'empleados' }, [5]],
  ]) {
    const result = await getMissingPhotoReport(actor, filter);
    assert.deepEqual(result.personas.map(p => p.id).sort((a,b)=>a-b), expected);
    assert(!JSON.stringify(result).includes('excluded-sentinel'));
  }
  let denied;
  try { await getMissingPhotoReport({ usuarioId:42,role:'empleado' },{ estado:'todos',rol:'todos' }); } catch(error) { denied = error; }
  assert.equal(denied?.statusCode, 403);
  await connection.query('UPDATE usuarios SET foto_perfil_url = ? WHERE id IN (1, 2, 5, 7)', ['https://example.invalid/updated.jpg']);
  assert.equal((await getMissingPhotoReport(actor,{ estado:'todos',rol:'todos' })).personas.length,0);
  console.log('MAX_SQL_FILTROS_IDENTIDADES_Y_ACTUALIZACION=OK');
} catch (error) {
  console.log('MAX_SQL_FALLO=' + String(error?.code || error?.name || 'Error').replace(/[^A-Za-z0-9_]/g,'')); code=1;
} finally {
  await pool?.end();
  if(connection) {
    try {
      for(const table of [...created].reverse()) {
        assert(['usuarios','roles'].includes(table));
        await connection.query(`DROP TABLE ${table}`);
      }
      console.log('MAX_SQL_FIXTURE_RETIRADO=OK');
    } catch { console.log('MAX_SQL_LIMPIEZA_FALLO=ERROR');code=1; }
    await connection.end();
  }
}
process.exit(code);
