// Pruebas de integración de autenticación, roles por condominio y aislamiento.
// Requieren un PostgreSQL con init.sql + migraciones + seed.sql + seed_003_roles.sql.
// Ejecutar con: SUMA_TEST_DB=true DB_HOST=... npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const activo = process.env.SUMA_TEST_DB === 'true';

process.env.AUTH_DEV_BYPASS = 'true';
process.env.NODE_ENV = 'test';
process.env.ENCRYPTION_KEY ||= 'a'.repeat(64);

const COND_1 = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const COND_2 = 'b2c3d4e5-f6a7-8901-bcde-f12345678901';
const UNIDAD_C1 = 'c3d4e5f6-a7b8-9012-cdef-123456789012';
const ADMIN_C2 = '55555555-5555-5555-5555-555555555555';
const SUPER = '66666666-6666-6666-6666-666666666666';

let servidor; let base; let consultar;

const como = async (firebaseUid, metodo, ruta, cuerpo) => {
  process.env.AUTH_DEV_FIREBASE_UID = firebaseUid;
  const headers = { 'Content-Type': 'application/json' };
  if (firebaseUid) headers.Authorization = 'Bearer dev-mock-token-12345';
  const r = await fetch(`${base}${ruta}`, { method: metodo, headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};

before(async () => {
  if (!activo) return;
  ({ consultar } = await import('../src/config/database.js'));
  await consultar(`INSERT INTO Usuarios (id, firebase_uid, rut, nombre_completo, email, rol, es_superadmin) VALUES
    ($1, 'uid_admin_c2', '11111111-1', 'Admin Cond 2', 'admin2@test.cl', 'admin', FALSE),
    ($2, 'uid_super', '22222222-2', 'Operador SUMA', 'super@test.cl', 'admin', TRUE)
    ON CONFLICT (id) DO NOTHING`, [ADMIN_C2, SUPER]);
  await consultar(`INSERT INTO Usuarios_Condominios (usuario_id, condominio_id, rol) VALUES ($1, $2, 'admin')
    ON CONFLICT DO NOTHING`, [ADMIN_C2, COND_2]);
  const { default: app } = await import('../src/app.js');
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}/api/v1`;
});

after(async () => {
  if (!activo) return;
  servidor?.close();
  await consultar('DELETE FROM Usuarios_Condominios WHERE usuario_id = ANY($1::uuid[])', [[ADMIN_C2, SUPER]]);
  await consultar('DELETE FROM Usuarios WHERE id = ANY($1::uuid[])', [[ADMIN_C2, SUPER]]);
  const { default: pool } = await import('../src/config/database.js');
  await pool?.end?.();
});

const t = (nombre, fn) => test(nombre, { skip: !activo && 'SUMA_TEST_DB no está activo' }, fn);

t('sin token responde 401; la info pública y el webhook no piden token', async () => {
  assert.equal((await como(null, 'GET', '/condominios')).status, 401);
  assert.equal((await como(null, 'GET', '/')).status, 200);
  const w = await como(null, 'POST', '/condominios/webhooks/pagos/flow', {});
  assert.notEqual(w.status, 401);
});

t('token de usuario no registrado: 403 en condominios, puede consultar /usuarios/verificar', async () => {
  assert.equal((await como('uid_desconocido', 'GET', '/condominios')).status, 403);
  const v = await como('uid_desconocido', 'POST', '/usuarios/verificar', { firebase_uid: 'firebase_uid_admin_001' });
  assert.equal(v.status, 200);
  assert.equal(v.body.datos.registrado, false, 'debe usar el UID del token, no el del body');
});

t('usuario no registrado solo puede registrarse a sí mismo y sin rol', async () => {
  const ajeno = await como('uid_nuevo', 'POST', '/usuarios', {
    firebase_uid: 'otro_uid', rut: '12345678-5', nombre_completo: 'X', email: 'x@test.cl',
  });
  assert.equal(ajeno.status, 403);
});

t('admin ve solo sus condominios', async () => {
  const r = await como('firebase_uid_admin_001', 'GET', '/condominios');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.datos.map((c) => c.id), [COND_1]);
  const r2 = await como('uid_admin_c2', 'GET', '/condominios');
  assert.deepEqual(r2.body.datos.map((c) => c.id), [COND_2]);
});

t('admin de otro condominio recibe 404 en recursos ajenos', async () => {
  assert.equal((await como('uid_admin_c2', 'GET', `/condominios/${COND_1}`)).status, 404);
  assert.equal((await como('uid_admin_c2', 'GET', `/condominios/${COND_1}/gastos`)).status, 404);
  assert.equal((await como('uid_admin_c2', 'GET', `/unidades/${UNIDAD_C1}`)).status, 404);
  assert.equal((await como('uid_admin_c2', 'GET', `/condominios/${COND_1}/pasarelas`)).status, 404);
  // Unidad del condominio 1 pedida a través de la URL del condominio 2.
  assert.equal((await como('uid_admin_c2', 'GET', `/condominios/${COND_2}/unidades/${UNIDAD_C1}`)).status, 404);
});

t('admin no puede crear unidades en un condominio ajeno', async () => {
  const r = await como('uid_admin_c2', 'POST', '/unidades', { condominio_id: COND_1, numero: '999', alicuota: 0.01 });
  assert.equal(r.status, 404);
});

t('admin accede a su condominio; residentes no acceden al portal admin', async () => {
  assert.equal((await como('firebase_uid_admin_001', 'GET', `/condominios/${COND_1}/gastos`)).status, 200);
  assert.equal((await como('firebase_uid_admin_001', 'GET', `/unidades/${UNIDAD_C1}`)).status, 200);
  assert.equal((await como('firebase_uid_propietario_001', 'GET', `/condominios/${COND_1}`)).status, 200);
  assert.equal((await como('firebase_uid_propietario_001', 'GET', `/condominios/${COND_1}/gastos`)).status, 403);
  assert.equal((await como('firebase_uid_conserje_001', 'GET', `/condominios/${COND_1}/unidades`)).status, 200);
  assert.equal((await como('firebase_uid_conserje_001', 'GET', `/condominios/${COND_1}/dashboard/financiero`)).status, 403);
});

t('crear y eliminar condominios es solo para superadmin', async () => {
  assert.equal((await como('firebase_uid_admin_001', 'POST', '/condominios', { nombre: 'X' })).status, 403);
  assert.equal((await como('firebase_uid_admin_001', 'DELETE', `/condominios/${COND_1}`)).status, 403);
  const r = await como('uid_super', 'GET', '/condominios');
  assert.equal(r.status, 200);
  assert.ok(r.body.datos.length >= 2);
  assert.equal((await como('uid_super', 'GET', `/condominios/${COND_2}/gastos`)).status, 200);
});

t('usuarios: admin ve solo los de sus condominios y nadie se cambia el rol', async () => {
  const r = await como('uid_admin_c2', 'GET', '/usuarios');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.datos.map((u) => u.id), [ADMIN_C2]);
  assert.equal((await como('uid_admin_c2', 'GET', '/usuarios/11111111-1111-1111-1111-111111111111')).status, 404);
  assert.equal((await como('firebase_uid_propietario_001', 'GET', '/usuarios')).status, 403);
  assert.equal((await como('firebase_uid_propietario_001', 'PUT', '/usuarios/22222222-2222-2222-2222-222222222222', { rol: 'admin' })).status, 403);
  assert.equal((await como('firebase_uid_admin_001', 'GET', '/usuarios/22222222-2222-2222-2222-222222222222')).status, 200);
});
