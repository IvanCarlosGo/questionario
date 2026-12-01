const { nanoid } = require('nanoid');
const db = require('../db');
const { requireRole } = require('../auth');
const { lerConfiguracoes, valoresFormulario } = require('../configuracoes');

async function obterTesteDoProfessor(id, professorId) {
  const [testes] = await db.pool.query(
    'SELECT * FROM testes WHERE id = ? AND professor_id = ? LIMIT 1',
    [id, professorId]
  );
  const teste = testes[0];
  if (teste) teste.perguntas = db.parseJson(teste.perguntas);
  return teste;
}

function testeNaoEncontrado(request, reply) {
  return reply.code(404).view('erro.ejs', {
    titulo: 'Teste não encontrado',
    mensagem: 'Este teste não existe ou não lhe pertence.',
    usuario: request.usuario
  });
}

async function mostrarTeste(request, reply, teste, extra = {}) {
  const [respostasRows] = await db.pool.query(
    `SELECT * FROM respostas
     WHERE teste_id = ?
     ORDER BY ano_letivo DESC, turma, aluno_nome`,
    [teste.id]
  );
  const respostas = respostasRows.map((r) => ({
    ...r,
    respostasDadas: db.parseJson(r.respostas_dadas),
    alunoNome: r.aluno_nome,
    enviadoEm: r.enviado_em
  }));

  const notas = respostas.map((r) => r.nota);
  const estatisticas = notas.length === 0 ? null : {
    media: notas.reduce((soma, n) => soma + n, 0) / notas.length,
    maxima: Math.max(...notas),
    minima: Math.min(...notas)
  };

  return reply.view('professor/teste.ejs', {
    usuario: request.usuario,
    teste,
    respostas,
    estatisticas,
    linkTeste: `${request.protocol}://${request.host}/t/${teste.id}`,
    config: extra.config || valoresFormulario(teste),
    erroConfig: extra.erroConfig || null,
    aviso: extra.aviso || null
  });
}

async function professorRoutes(fastify) {
  fastify.addHook('preHandler', requireRole('professor'));

  fastify.get('/', async (request, reply) => {
    const [testes] = await db.pool.query(
      `SELECT t.*, COUNT(r.id) AS total_respostas, AVG(r.nota / r.total * 100) AS media_percentagem
       FROM testes t
       LEFT JOIN respostas r ON r.teste_id = t.id
       WHERE t.professor_id = ?
       GROUP BY t.id
       ORDER BY t.criado_em DESC`,
      [request.usuario.id]
    );

    const testesComContagem = testes.map((teste) => ({
      ...teste,
      perguntas: db.parseJson(teste.perguntas),
      totalRespostas: teste.total_respostas,
      mediaPercentagem: teste.media_percentagem === null ? null : Math.round(Number(teste.media_percentagem))
    }));

    return reply.view('professor/dashboard.ejs', {
      usuario: request.usuario,
      testes: testesComContagem
    });
  });

  fastify.get('/testes/novo', async (request, reply) => {
    return reply.view('professor/novo-teste.ejs', {
      usuario: request.usuario,
      erro: null,
      valores: null,
      config: valoresFormulario(null)
    });
  });

  fastify.post('/testes/novo', async (request, reply) => {
    const { titulo, descricao } = request.body;
    const perguntasBody = request.body.perguntas;
    const voltarComErro = (erro) => reply.view('professor/novo-teste.ejs', {
      usuario: request.usuario,
      erro,
      valores: request.body,
      config: valoresFormulario(request.body)
    });

    if (!titulo || !perguntasBody || typeof perguntasBody !== 'object') {
      return voltarComErro('Preencha o título e pelo menos uma pergunta.');
    }

    const { config, erro: erroConfig } = lerConfiguracoes(request.body);
    if (erroConfig) return voltarComErro(erroConfig);

    const perguntas = Object.values(perguntasBody)
      .map((p) => {
        const opcoes = Object.values(p.opcoes || {})
          .map((o) => (o || '').trim())
          .filter((o) => o.length > 0);
        return {
          id: nanoid(),
          enunciado: (p.enunciado || '').trim(),
          opcoes,
          respostaCorreta: parseInt(p.respostaCorreta, 10)
        };
      })
      .filter((p) => p.enunciado.length > 0 && p.opcoes.length >= 2 && !Number.isNaN(p.respostaCorreta));

    if (perguntas.length === 0) {
      return voltarComErro('Cada pergunta precisa de um enunciado, pelo menos 2 opções e uma resposta correta selecionada.');
    }

    const teste = {
      id: nanoid(),
      professorId: request.usuario.id,
      titulo: titulo.trim(),
      descricao: (descricao || '').trim()
    };

    await db.pool.query(
      `INSERT INTO testes
         (id, professor_id, titulo, descricao, perguntas, abre_em, fecha_em,
          baralhar_perguntas, uma_por_vez, mostrar_resultado, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [teste.id, teste.professorId, teste.titulo, teste.descricao, JSON.stringify(perguntas),
        config.abreEm, config.fechaEm, config.baralharPerguntas ? 1 : 0, config.umaPorVez ? 1 : 0,
        config.mostrarResultado, new Date()]
    );

    return reply.redirect(`/professor/testes/${teste.id}`);
  });

  fastify.get('/testes/:id', async (request, reply) => {
    const teste = await obterTesteDoProfessor(request.params.id, request.usuario.id);
    if (!teste) return testeNaoEncontrado(request, reply);
    const aviso = request.query.guardado ? 'Configurações guardadas.' : null;
    return mostrarTeste(request, reply, teste, { aviso });
  });

  fastify.post('/testes/:id/configuracoes', async (request, reply) => {
    const teste = await obterTesteDoProfessor(request.params.id, request.usuario.id);
    if (!teste) return testeNaoEncontrado(request, reply);

    const body = request.body || {};
    const { config, erro } = lerConfiguracoes(body);
    if (erro) {
      return mostrarTeste(request, reply, teste, { erroConfig: erro, config: valoresFormulario(body) });
    }

    await db.pool.query(
      `UPDATE testes
       SET abre_em = ?, fecha_em = ?, baralhar_perguntas = ?, uma_por_vez = ?, mostrar_resultado = ?
       WHERE id = ? AND professor_id = ?`,
      [config.abreEm, config.fechaEm, config.baralharPerguntas ? 1 : 0, config.umaPorVez ? 1 : 0,
        config.mostrarResultado, teste.id, request.usuario.id]
    );
    return reply.redirect(`/professor/testes/${teste.id}?guardado=1#configuracoes`);
  });

  fastify.post('/testes/:id/publicar', async (request, reply) => {
    const publicar = (request.body || {}).publicar === '1' ? 1 : 0;
    await db.pool.query(
      'UPDATE testes SET resultado_publicado = ? WHERE id = ? AND professor_id = ?',
      [publicar, request.params.id, request.usuario.id]
    );
    return reply.redirect(`/professor/testes/${request.params.id}`);
  });

  fastify.post('/testes/:id/eliminar', async (request, reply) => {
    await db.pool.query(
      'DELETE FROM testes WHERE id = ? AND professor_id = ?',
      [request.params.id, request.usuario.id]
    );
    return reply.redirect('/professor');
  });

  fastify.get('/relatorios', async (request, reply) => {
    const [resumoPorTeste] = await db.pool.query(
      `SELECT t.id, t.titulo, t.criado_em,
              COUNT(r.id) AS total_respostas,
              AVG(r.nota) AS media_nota,
              AVG(r.nota / r.total * 100) AS media_percentagem,
              MAX(r.nota) AS nota_maxima,
              MIN(r.nota) AS nota_minima,
              JSON_LENGTH(t.perguntas) AS total_perguntas
       FROM testes t
       LEFT JOIN respostas r ON r.teste_id = t.id
       WHERE t.professor_id = ?
       GROUP BY t.id
       ORDER BY t.criado_em DESC`,
      [request.usuario.id]
    );

    const [todasRespostas] = await db.pool.query(
      `SELECT r.id, r.nota, r.total, r.enviado_em, r.aluno_nome, r.turma, r.ano_letivo,
              t.titulo AS teste_titulo
       FROM respostas r
       JOIN testes t ON t.id = r.teste_id
       WHERE t.professor_id = ?
       ORDER BY r.enviado_em DESC`,
      [request.usuario.id]
    );

    return reply.view('professor/relatorios.ejs', {
      usuario: request.usuario,
      resumoPorTeste,
      todasRespostas
    });
  });
}

module.exports = professorRoutes;
