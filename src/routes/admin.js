const db = require('../db');
const definicoes = require('../definicoes');
const utilizadores = require('../utilizadores');
const { requireRole } = require('../auth');
const { normalizarTurmas } = require('../configuracoes');

// Mensagens de confirmação mostradas depois de um redirecionamento (?ok=...).
const MENSAGENS = {
  criado: 'Conta criada.',
  atualizado: 'Dados atualizados.',
  password: 'Palavra-passe reposta.',
  ativado: 'Conta ativada.',
  desativado: 'Conta desativada. O utilizador deixa de conseguir entrar.',
  eliminado: 'Conta eliminada.',
  definicoes: 'Definições guardadas.'
};

function mensagem(request) {
  return MENSAGENS[request.query && request.query.ok] || null;
}

async function listarUtilizadores() {
  const [rows] = await db.pool.query(
    `SELECT u.id, u.nome, u.username, u.role, u.ativo, u.criado_em,
            COUNT(DISTINCT t.id) AS total_testes,
            COUNT(r.id) AS total_respostas
     FROM users u
     LEFT JOIN testes t ON t.professor_id = u.id
     LEFT JOIN respostas r ON r.teste_id = t.id
     WHERE u.role IN ('professor', 'admin')
     GROUP BY u.id
     ORDER BY u.ativo DESC, u.role = 'admin' DESC, u.nome`
  );
  return rows;
}

async function estatisticas() {
  const [[linha]] = await db.pool.query(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE role = 'professor' AND ativo = 1) AS professores,
       (SELECT COUNT(*) FROM testes) AS testes,
       (SELECT COUNT(*) FROM respostas) AS respostas,
       (SELECT COUNT(DISTINCT turma) FROM respostas) AS turmas`
  );
  return linha;
}

async function obterUtilizador(id) {
  const [rows] = await db.pool.query(
    "SELECT * FROM users WHERE id = ? AND role IN ('professor', 'admin') LIMIT 1",
    [id]
  );
  return rows[0] || null;
}

async function adminRoutes(fastify) {
  fastify.addHook('preHandler', requireRole('admin'));

  async function mostrarPainel(request, reply, extra = {}) {
    return reply.view('admin/painel.ejs', {
      usuario: request.usuario,
      secao: 'admin',
      utilizadores: await listarUtilizadores(),
      stats: await estatisticas(),
      sucesso: mensagem(request),
      erroNovo: extra.erroNovo || null,
      valoresNovo: extra.valoresNovo || { nome: '', username: '', role: 'professor' }
    });
  }

  fastify.get('/', async (request, reply) => mostrarPainel(request, reply));

  fastify.post('/utilizadores', async (request, reply) => {
    const body = request.body || {};
    const username = utilizadores.limparUsername(body.username);
    const role = utilizadores.PAPEIS.includes(body.role) ? body.role : 'professor';
    const valoresNovo = { nome: body.nome || '', username, role };

    const erro = (await utilizadores.validarDados({ nome: body.nome, username }))
      || utilizadores.validarPassword(body.password);
    if (erro) return mostrarPainel(request, reply, { erroNovo: erro, valoresNovo });

    await utilizadores.criar({ nome: body.nome, username, password: body.password, role });
    return reply.redirect('/admin?ok=criado');
  });

  async function mostrarUtilizador(request, reply, alvo, extra = {}) {
    const [[contagem]] = await db.pool.query(
      `SELECT COUNT(DISTINCT t.id) AS testes, COUNT(r.id) AS respostas
       FROM testes t LEFT JOIN respostas r ON r.teste_id = t.id
       WHERE t.professor_id = ?`,
      [alvo.id]
    );
    return reply.view('admin/utilizador.ejs', {
      usuario: request.usuario,
      secao: 'admin',
      alvo,
      contagem,
      proprio: alvo.id === request.usuario.id,
      sucesso: mensagem(request),
      erro: extra.erro || null,
      erroPassword: extra.erroPassword || null
    });
  }

  fastify.get('/utilizadores/:id', async (request, reply) => {
    const alvo = await obterUtilizador(request.params.id);
    if (!alvo) return reply.redirect('/admin');
    return mostrarUtilizador(request, reply, alvo);
  });

  fastify.post('/utilizadores/:id', async (request, reply) => {
    const alvo = await obterUtilizador(request.params.id);
    if (!alvo) return reply.redirect('/admin');

    const body = request.body || {};
    const username = utilizadores.limparUsername(body.username);
    const role = utilizadores.PAPEIS.includes(body.role) ? body.role : alvo.role;

    let erro = await utilizadores.validarDados({ nome: body.nome, username, idAtual: alvo.id });
    if (!erro && alvo.role === 'admin' && role !== 'admin') {
      if (alvo.id === request.usuario.id) erro = 'Não pode retirar a si próprio o papel de administrador.';
      else if ((await utilizadores.contarAdminsAtivos(alvo.id)) === 0) erro = 'Tem de existir pelo menos um administrador ativo.';
    }
    if (erro) {
      return mostrarUtilizador(request, reply, { ...alvo, nome: body.nome, username, role }, { erro });
    }

    await db.pool.query(
      'UPDATE users SET nome = ?, username = ?, role = ? WHERE id = ?',
      [String(body.nome).trim().slice(0, 255), username, role, alvo.id]
    );
    return reply.redirect(`/admin/utilizadores/${alvo.id}?ok=atualizado`);
  });

  fastify.post('/utilizadores/:id/palavra-passe', async (request, reply) => {
    const alvo = await obterUtilizador(request.params.id);
    if (!alvo) return reply.redirect('/admin');

    const body = request.body || {};
    const erro = utilizadores.validarPassword(body.password)
      || (body.password !== body.confirmar ? 'A confirmação não coincide com a palavra-passe.' : null);
    if (erro) return mostrarUtilizador(request, reply, alvo, { erroPassword: erro });

    await utilizadores.definirPassword(alvo.id, body.password);
    return reply.redirect(`/admin/utilizadores/${alvo.id}?ok=password`);
  });

  fastify.post('/utilizadores/:id/ativo', async (request, reply) => {
    const alvo = await obterUtilizador(request.params.id);
    if (!alvo) return reply.redirect('/admin');

    const ativar = (request.body || {}).ativo === '1';
    if (!ativar) {
      if (alvo.id === request.usuario.id) {
        return mostrarUtilizador(request, reply, alvo, { erro: 'Não pode desativar a sua própria conta.' });
      }
      if (alvo.role === 'admin' && (await utilizadores.contarAdminsAtivos(alvo.id)) === 0) {
        return mostrarUtilizador(request, reply, alvo, { erro: 'Tem de existir pelo menos um administrador ativo.' });
      }
    }
    await db.pool.query('UPDATE users SET ativo = ? WHERE id = ?', [ativar ? 1 : 0, alvo.id]);
    const destino = (request.body || {}).voltar === 'painel' ? '/admin' : `/admin/utilizadores/${alvo.id}`;
    return reply.redirect(`${destino}?ok=${ativar ? 'ativado' : 'desativado'}`);
  });

  fastify.post('/utilizadores/:id/eliminar', async (request, reply) => {
    const alvo = await obterUtilizador(request.params.id);
    if (!alvo) return reply.redirect('/admin');
    if (alvo.id === request.usuario.id) {
      return mostrarUtilizador(request, reply, alvo, { erro: 'Não pode eliminar a sua própria conta.' });
    }
    if (alvo.role === 'admin' && (await utilizadores.contarAdminsAtivos(alvo.id)) === 0) {
      return mostrarUtilizador(request, reply, alvo, { erro: 'Tem de existir pelo menos um administrador ativo.' });
    }
    // Os testes e respostas do professor são eliminados em cascata.
    await db.pool.query('DELETE FROM users WHERE id = ?', [alvo.id]);
    return reply.redirect('/admin?ok=eliminado');
  });

  fastify.get('/definicoes', async (request, reply) => {
    return reply.view('admin/definicoes.ejs', {
      usuario: request.usuario,
      secao: 'admin',
      valores: request.definicoes,
      anoAutomatico: definicoes.anoLetivoAutomatico(),
      sucesso: mensagem(request),
      erro: null
    });
  });

  fastify.post('/definicoes', async (request, reply) => {
    const body = request.body || {};
    const valores = {
      nomeEscola: String(body.nome_escola || '').trim().slice(0, 120),
      anoLetivo: String(body.ano_letivo || '').trim().slice(0, 20),
      turmasEscola: normalizarTurmas(body.turmas, 200),
      registoAberto: body.registo_aberto === '1'
    };

    if (valores.anoLetivo && !/^\d{4}\/\d{4}$/.test(valores.anoLetivo)) {
      return reply.view('admin/definicoes.ejs', {
        usuario: request.usuario,
        secao: 'admin',
        valores,
        anoAutomatico: definicoes.anoLetivoAutomatico(),
        sucesso: null,
        erro: 'O ano letivo deve ter o formato 2026/2027 (ou ficar em branco).'
      });
    }

    await definicoes.guardar(valores);
    return reply.redirect('/admin/definicoes?ok=definicoes');
  });
}

module.exports = adminRoutes;
