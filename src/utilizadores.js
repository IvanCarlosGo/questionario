// Criação, validação e consulta de contas (professores e administradores).
const bcrypt = require('bcryptjs');
const { nanoid } = require('nanoid');
const db = require('./db');

const PAPEIS = ['professor', 'admin'];
const MIN_PASSWORD = 6;
const REGEX_USERNAME = /^[a-z0-9._-]{3,50}$/;

function limparUsername(valor) {
  return String(valor || '').trim().toLowerCase();
}

function validarPassword(password) {
  if (!password || String(password).length < MIN_PASSWORD) {
    return `A palavra-passe tem de ter pelo menos ${MIN_PASSWORD} caracteres.`;
  }
  return null;
}

// Valida nome e nome de utilizador. Devolve a mensagem de erro ou null.
async function validarDados({ nome, username, idAtual = null }) {
  if (!String(nome || '').trim()) return 'Indique o nome.';
  if (!REGEX_USERNAME.test(username)) {
    return 'O nome de utilizador deve ter 3 a 50 caracteres: letras minúsculas, números, ponto, hífen ou _.';
  }
  const [existentes] = await db.pool.query(
    'SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1',
    [username, idAtual || '']
  );
  if (existentes.length > 0) return 'Já existe um utilizador com esse nome de utilizador.';
  return null;
}

async function criar({ nome, username, password, role = 'professor' }) {
  const user = {
    id: nanoid(),
    nome: String(nome).trim().slice(0, 255),
    username,
    role: PAPEIS.includes(role) ? role : 'professor'
  };
  await db.pool.query(
    'INSERT INTO users (id, nome, username, password_hash, role, ativo, criado_em) VALUES (?, ?, ?, ?, ?, 1, ?)',
    [user.id, user.nome, user.username, bcrypt.hashSync(password, 10), user.role, new Date()]
  );
  return user;
}

async function definirPassword(id, password) {
  await db.pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(password, 10), id]);
}

function passwordCorreta(user, password) {
  return !!user && bcrypt.compareSync(password || '', user.password_hash);
}

async function contarAdminsAtivos(excetoId = '') {
  const [rows] = await db.pool.query(
    "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND ativo = 1 AND id <> ?",
    [excetoId]
  );
  return Number(rows[0].n);
}

// Garante que existe pelo menos um administrador. Usa ADMIN_USERNAME e
// ADMIN_PASSWORD do ambiente para criar o primeiro.
async function garantirAdmin(log = console) {
  const [rows] = await db.pool.query("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'");
  if (Number(rows[0].n) > 0) return;

  const username = limparUsername(process.env.ADMIN_USERNAME || 'admin');
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  const [existente] = await db.pool.query('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
  if (existente.length > 0) {
    // Já há uma conta com esse nome: promove-a a administrador.
    await db.pool.query("UPDATE users SET role = 'admin', ativo = 1 WHERE id = ?", [existente[0].id]);
    log.info(`Conta "${username}" promovida a administrador.`);
    return;
  }
  await criar({ nome: 'Administrador', username, password, role: 'admin' });
  log.info(`Administrador criado: utilizador "${username}". Altere a palavra-passe em "A minha conta".`);
}

module.exports = {
  PAPEIS,
  MIN_PASSWORD,
  limparUsername,
  validarPassword,
  validarDados,
  criar,
  definirPassword,
  passwordCorreta,
  contarAdminsAtivos,
  garantirAdmin
};
