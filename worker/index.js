const cookie = '__Host-agenda_session';
const sessionSeconds = 8 * 60 * 60;
const encoder = new TextEncoder();
const bytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
const base64 = value => btoa(String.fromCharCode(...new Uint8Array(value)));

async function verifier(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return base64(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 100000
  }, key, 256));
}

async function digest(token) {
  return base64(await crypto.subtle.digest('SHA-256', encoder.encode(token)));
}

function matches(left, right) {
  let different = left.length ^ right.length;
  for (let i = 0; i < left.length; i++) different |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return different === 0;
}

function sessionCookie(value, seconds) {
  return cookie + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + seconds;
}

function response(body, status, headers = {}) {
  return new Response(body, { status, headers: {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  } });
}

function redirect(location, headers = {}) {
  return response(null, 303, { Location: location, ...headers });
}

function authPage(setup, message = '', status = 200) {
  const title = setup ? 'Criar acesso do dono' : 'Entrar no Agenda Auto';
  const hint = setup ? 'Defina seu usuário e uma senha de 6 números.' : 'Entre com seu usuário e sua senha.';
  return response('<!doctype html><html lang="pt-BR"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="theme-color" content="#132c24">' +
    '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">' +
    '<link rel="apple-touch-icon" href="/icon-180.png"><title>' + title + '</title>' +
    '<style>*{box-sizing:border-box}body{margin:0;background:#f0f3f1;color:#172b25;font:16px system-ui,sans-serif}' +
    'header{background:#132c24;color:white;padding:20px;font-weight:700}main{max-width:440px;margin:8vh auto;padding:22px}' +
    'h1{font-size:27px}p{line-height:1.5}form{background:white;padding:20px;border:1px solid #dce5df;border-radius:16px;display:grid;gap:14px}' +
    'label{display:grid;gap:5px}input,button{min-width:0;font:inherit;border:1px solid #b9cbc1;border-radius:9px;padding:10px 12px}' +
    'button{background:#14533b;color:white;cursor:pointer;font-weight:700}.error{color:#a02c26}</style>' +
    '<header>Agenda Auto</header><main><h1>' + title + '</h1><p>' + hint + '</p>' +
    (message ? '<p role="alert" class="error">' + message + '</p>' : '') +
    '<form method="post" action="/acesso"><label>Usuário<input name="username" required minlength="3" maxlength="40" ' +
    'autocapitalize="none" spellcheck="false" autocomplete="username"></label>' +
    '<label>Senha<input name="password" type="password" required ' +
    (setup ? 'minlength="6" maxlength="6" pattern="[0-9]{6}" inputmode="numeric" autocomplete="new-password"' : 'maxlength="128" autocomplete="current-password"') +
    '></label>' + (setup ? '<label>Confirme a senha<input type="password" name="confirm" required minlength="6" maxlength="6" pattern="[0-9]{6}" inputmode="numeric" autocomplete="new-password"></label>' : '') +
    '<button>' + (setup ? 'Criar acesso' : 'Entrar') + '</button></form></main></html>',
    status, {'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'"});
}

async function startSession(db, now) {
  const token = base64(crypto.getRandomValues(new Uint8Array(32)));
  await db.batch([
    db.prepare('DELETE FROM owner_session WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO owner_session (token_hash, expires_at) VALUES (?, ?)').bind(await digest(token), now + sessionSeconds)
  ]);
  return redirect('/', { 'Set-Cookie': sessionCookie(token, sessionSeconds) });
}

async function authenticate(request, db, account, identity, now) {
  if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) {
    return response('Formato inválido.', 415);
  }
  // Reject oversized form submissions before parsing.
  const reader = request.body?.getReader();
  if (!reader) return response('Formulário inválido.', 400);
  const decoder = new TextDecoder();
  let encoded = '', size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > 4096) {
      await reader.cancel();
      return response('Formulário muito grande.', 413);
    }
    encoded += decoder.decode(part.value, { stream: true });
  }
  const form = new URLSearchParams(encoded + decoder.decode());
  const username = (form.get('username') ?? '').trim().toLowerCase();
  const password = form.get('password') ?? '';
  if (!account) {
    if (!/^[a-z0-9._-]{3,40}$/.test(username) || !/^[0-9]{6}$/.test(password) || form.get('confirm') !== password) {
      return authPage(true, 'Use de 3 a 40 letras sem acento, números, pontos, hífens ou sublinhados no usuário. Digite a mesma senha de 6 números nos dois campos.', 400);
    }
    const salt = base64(crypto.getRandomValues(new Uint8Array(24)));
    const created = await db.prepare('INSERT OR IGNORE INTO owner_account (id, identity, username, salt, verifier) VALUES (1, ?, ?, ?, ?)')
      .bind(identity, username, salt, await verifier(password, salt)).run();
    return created.meta.changes === 1 ? startSession(db, now) : redirect('/');
  }
  const attempt = await db.prepare(`UPDATE owner_account SET
    failed_attempts = CASE WHEN attempt_window <= ? THEN 1 ELSE failed_attempts + 1 END,
    attempt_window = CASE WHEN attempt_window <= ? THEN ? ELSE attempt_window END
    WHERE id = 1 AND (attempt_window <= ? OR failed_attempts < 8)
    RETURNING failed_attempts`).bind(now, now, now + 900, now).first();
  if (!attempt) return authPage(false, 'Muitas tentativas. Aguarde até 15 minutos e tente novamente.', 429);
  const received = password.length > 0 && password.length <= 128 ? await verifier(password, account.salt) : '';
  if (!matches(account.verifier, received) || username !== account.username) {
    return authPage(false, 'Usuário ou senha incorretos.', 401);
  }
  await db.prepare('UPDATE owner_account SET failed_attempts = 0, attempt_window = 0 WHERE id = 1').run();
  return startSession(db, now);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const asset = Object.hasOwn(assets, path) ? assets[path] : undefined;
    const readable = ['GET','HEAD'].includes(request.method);
    if (readable && asset && path !== '/') {
      return response(request.method === 'HEAD' ? null : bytes(asset.body), 200, { 'Content-Type': asset.type });
    }
    const identity = request.headers.get('oai-authenticated-user-id');
    if (!identity) return response('Entre na conta do ChatGPT autorizada para acessar este site.', 403);
    if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) {
      return response('Origem inválida.', 403);
    }
    const db = env.DB;
    const now = Math.floor(Date.now() / 1000);
    const account = await db.prepare('SELECT identity, username, salt, verifier FROM owner_account WHERE id = 1').first();
    if (account && account.identity !== identity) return response('Acesso reservado ao dono.', 403);
    if (path === '/acesso' && request.method === 'POST') return authenticate(request, db, account, identity, now);
    const token = request.headers.get('Cookie')?.split(';').map(value => value.trim())
      .find(value => value.startsWith(cookie + '='))?.slice(cookie.length + 1);
    const hash = token && /^[A-Za-z0-9+/]{43}=$/.test(token) ? await digest(token) : null;
    if (path === '/sair' && request.method === 'POST') {
      if (hash) await db.prepare('DELETE FROM owner_session WHERE token_hash = ?').bind(hash).run();
      return redirect('/', { 'Set-Cookie': sessionCookie('', 0), 'Clear-Site-Data': '"cache"' });
    }

    const session = account && hash && await db.prepare('SELECT 1 FROM owner_session WHERE token_hash = ? AND expires_at > ?').bind(hash, now).first();
    if (path.startsWith('/api/')) {
      return session ? businessAPI(path,request,db,now) : response('Sessão expirada.',401);
    }
    if (path !== '/' || !readable) return response('Página não encontrada.', 404);
    if (!session) {
      const page = authPage(!account);
      return request.method === 'HEAD' ? new Response(null, { status: page.status, headers: page.headers }) : page;
    }
    return response(request.method === 'HEAD' ? null : bytes(assets['/'].body), 200, { 'Content-Type': assets['/'].type });
  }
};

