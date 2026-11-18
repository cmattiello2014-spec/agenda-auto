const collections = ['agenda','services','cash','vendors','quotes','payments','materials','movements','photos','clients'];
const photoId = /^[a-f0-9-]{36}$/;

async function readBody(request, limit) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  const buffer = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.length; }
  return buffer;
}

async function businessAPI(path, request, db, now) {
  const json = (value, status = 200) => response(JSON.stringify(value), status, {'Content-Type':'application/json; charset=utf-8'});
  if (path === '/api/dados' && request.method === 'GET') {
    const row = await db.prepare('SELECT revision, state_json FROM business_state WHERE id = 1').first();
    return json(row ? {revision:row.revision, data:JSON.parse(row.state_json)} : {revision:0,data:null});
  }
  if (path === '/api/dados' && request.method === 'POST') {
    const body = await readBody(request, 900000);
    if (!body) return json({error:'Os registros excedem o limite de armazenamento por atualização.'},413);
    let input;
    try { input=JSON.parse(new TextDecoder().decode(body)); } catch { return json({error:'Dados inválidos.'},400); }
    const { revision, data } = input ?? {};
    if(data && typeof data==='object' && !Object.hasOwn(data, 'clients')) data.clients=[];
    if (!Number.isSafeInteger(revision) || revision < 0 || !data ||
        !collections.every(key => Array.isArray(data[key]) && data[key].every(row => typeof row?.id === 'string'))) {
      return json({error:'Dados inválidos.'},400);
    }
    const state = JSON.stringify(data);
    const update = revision === 0
      ? db.prepare('INSERT OR IGNORE INTO business_state VALUES (1, 1, ?, ?)').bind(state,now)
      : db.prepare('UPDATE business_state SET revision = revision + 1, state_json = ?, saved_at = ? WHERE id = 1 AND revision = ?').bind(state,now,revision);
    const result = await update.run();
    if (result.meta.changes !== 1) return json({error:'Os dados mudaram em outro aparelho. Atualize os dados antes de salvar novamente.'},409);
    return json({revision:revision+1});
  }
  if (path === '/api/copias' && request.method === 'GET') {
    const rows = await db.prepare('SELECT day, revision FROM business_backup ORDER BY day DESC LIMIT 30').all();
    return json(rows.results);
  }
  const backup = /^\/api\/copias\/(\d{4}-\d{2}-\d{2})$/.exec(path);
  if (backup && request.method === 'GET') {
    const row = await db.prepare('SELECT state_json FROM business_backup WHERE day = ?').bind(backup[1]).first();
    return row ? response(row.state_json,200,{'Content-Type':'application/json; charset=utf-8'}) : json({error:'Cópia não encontrada.'},404);
  }
  if (path === '/api/fotos' && request.method === 'POST') {
    const image = await readBody(request, 280000);
    if (!image || image[0] !== 255 || image[1] !== 216 || image[2] !== 255) return json({error:'Imagem JPEG inválida ou grande demais.'},400);
    const id = crypto.randomUUID();
    await db.prepare('INSERT INTO vehicle_photo VALUES (?, ?)').bind(id,image).run();
    return json({id},201);
  }
  const photo = path.slice('/api/fotos/'.length);
  if (path.startsWith('/api/fotos/') && photoId.test(photo) && request.method === 'GET') {
    const row = await db.prepare('SELECT image FROM vehicle_photo WHERE id = ?').bind(photo).first();
    return row ? response(Uint8Array.from(row.image),200,{'Content-Type':'image/jpeg'}) : json({error:'Foto não encontrada.'},404);
  }
  return json({error:'Rota não encontrada.'},404);
}
