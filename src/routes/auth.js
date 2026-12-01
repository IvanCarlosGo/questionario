const bcrypt = require('bcryptjs');
const { nanoid } = require('nanoid');
const db = require('../db');

async function authRoutes(fastify) {
  fastify.get('/login', async (request, reply) => {
    if (request.usuario) return reply.redirect('/');
    return reply.view('login.ejs', { erro: null });
  });

  fastify.post('/login', async (request, reply) => {
    const { username, password } = request.body;
    const [rows] = await db.pool.query(
      "SELECT * FROM users WHERE username = ? AND role = 'professor' LIMIT 1",
      [(username || '').trim().toLowerCase()]
    );
    const user = rows[0];

    if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
      return reply.view('login.ejs', { erro: 'Utilizador ou palavra-passe inválidos.' });
    }

    request.session.set('userId', user.id);
    request.session.set('role', user.role);
    return reply.redirect('/');
  });

  fastify.get('/registar', async (request, reply) => {
    if (request.usuario) return reply.redirect('/');
    return reply.view('registar.ejs', { erro: null });
  });

  fastify.post('/registar', async (request, reply) => {
    // Só os professores têm conta; os alunos entram pelo link do teste.
    const { nome, username, password } = request.body;
    const role = 'professor';
    const usernameLimpo = (username || '').trim().toLowerCase();

    if (!nome || !usernameLimpo || !password) {
      return reply.view('registar.ejs', { erro: 'Preencha todos os campos corretamente.' });
    }

    const [existentes] = await db.pool.query(
      'SELECT id FROM users WHERE username = ? LIMIT 1',
      [usernameLimpo]
    );
    if (existentes.length > 0) {
      return reply.view('registar.ejs', { erro: 'Já existe um utilizador com esse nome de utilizador.' });
    }

    const user = {
      id: nanoid(),
      nome: nome.trim(),
      username: usernameLimpo,
      passwordHash: bcrypt.hashSync(password, 10),
      role
    };

    await db.pool.query(
      'INSERT INTO users (id, nome, username, password_hash, role, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
      [user.id, user.nome, user.username, user.passwordHash, user.role, new Date()]
    );

    request.session.set('userId', user.id);
    request.session.set('role', user.role);
    return reply.redirect('/');
  });

  fastify.post('/logout', async (request, reply) => {
    request.session.delete();
    return reply.redirect('/login');
  });
}

module.exports = authRoutes;
