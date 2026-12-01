const db = require('../db');
const definicoes = require('../definicoes');
const utilizadores = require('../utilizadores');
const { requireLogin } = require('../auth');

async function authRoutes(fastify) {
  fastify.get('/login', async (request, reply) => {
    if (request.usuario) return reply.redirect('/');
    return reply.view('login.ejs', { erro: null });
  });

  fastify.post('/login', async (request, reply) => {
    const { username, password } = request.body || {};
    const [rows] = await db.pool.query(
      "SELECT * FROM users WHERE username = ? AND role IN ('professor', 'admin') LIMIT 1",
      [utilizadores.limparUsername(username)]
    );
    const user = rows[0];

    if (!utilizadores.passwordCorreta(user, password)) {
      return reply.view('login.ejs', { erro: 'Utilizador ou palavra-passe inválidos.' });
    }
    if (!user.ativo) {
      return reply.view('login.ejs', { erro: 'Esta conta está desativada. Fale com o administrador.' });
    }

    request.session.set('userId', user.id);
    return reply.redirect('/');
  });

  // Registo público de professores (pode ser desligado pelo administrador).
  async function registoFechado(reply) {
    const def = await definicoes.obter();
    if (def.registoAberto) return false;
    reply.code(403).view('erro.ejs', {
      titulo: 'Registo indisponível',
      mensagem: 'As contas de professor são criadas pelo administrador. Peça-lhe o acesso.',
      usuario: null
    });
    return true;
  }

  fastify.get('/registar', async (request, reply) => {
    if (request.usuario) return reply.redirect('/');
    if (await registoFechado(reply)) return reply;
    return reply.view('registar.ejs', { erro: null });
  });

  fastify.post('/registar', async (request, reply) => {
    if (await registoFechado(reply)) return reply;
    const { nome, password } = request.body || {};
    const username = utilizadores.limparUsername(request.body && request.body.username);

    const erro = (await utilizadores.validarDados({ nome, username })) || utilizadores.validarPassword(password);
    if (erro) return reply.view('registar.ejs', { erro });

    const user = await utilizadores.criar({ nome, username, password, role: 'professor' });
    request.session.set('userId', user.id);
    return reply.redirect('/');
  });

  fastify.post('/logout', async (request, reply) => {
    request.session.delete();
    return reply.redirect('/login');
  });

  // "A minha conta": alterar nome e palavra-passe.
  fastify.get('/conta', { preHandler: requireLogin }, async (request, reply) => {
    return reply.view('conta.ejs', { usuario: request.usuario, erro: null, sucesso: null });
  });

  fastify.post('/conta', { preHandler: requireLogin }, async (request, reply) => {
    const body = request.body || {};
    const responder = (erro, sucesso) => reply.view('conta.ejs', { usuario: request.usuario, erro, sucesso });

    if (body.acao === 'nome') {
      const nome = String(body.nome || '').trim();
      if (!nome) return responder('Indique o nome.', null);
      await db.pool.query('UPDATE users SET nome = ? WHERE id = ?', [nome.slice(0, 255), request.usuario.id]);
      request.usuario.nome = nome;
      return responder(null, 'Nome atualizado.');
    }

    if (!utilizadores.passwordCorreta(request.usuario, body.atual)) {
      return responder('A palavra-passe atual está errada.', null);
    }
    const erro = utilizadores.validarPassword(body.nova);
    if (erro) return responder(erro, null);
    if (body.nova !== body.confirmar) return responder('A confirmação não coincide com a nova palavra-passe.', null);

    await utilizadores.definirPassword(request.usuario.id, body.nova);
    return responder(null, 'Palavra-passe alterada.');
  });
}

module.exports = authRoutes;
