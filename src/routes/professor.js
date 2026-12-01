const { nanoid } = require('nanoid');
const db = require('../db');
const definicoes = require('../definicoes');
const { requireRole } = require('../auth');
const { lerConfiguracoes, valoresFormulario, turmasDoTeste } = require('../configuracoes');

function compararTurmas(a, b) {
  return a.localeCompare(b, 'pt', { numeric: true, sensitivity: 'base' });
}

function percentagem(r) {
  return r.total ? (r.nota / r.total) * 100 : 0;
}

// Agrega respostas: quantidade, média/melhor/pior em percentagem.
function agregar(respostas) {
  if (respostas.length === 0) return null;
  const pcts = respostas.map(percentagem);
  return {
    total: respostas.length,
    media: pcts.reduce((s, p) => s + p, 0) / pcts.length,
    melhor: Math.max(...pcts),
    pior: Math.min(...pcts)
  };
}

function agruparPorTurma(respostas) {
  const grupos = new Map();
  for (const r of respostas) {
    if (!grupos.has(r.turma)) grupos.set(r.turma, []);
    grupos.get(r.turma).push(r);
  }
  return [...grupos.entries()]
    .map(([turma, lista]) => ({
      turma,
      ...agregar(lista),
      testes: new Set(lista.map((r) => r.teste_id)).size
    }))
    .sort((a, b) => compararTurmas(a.turma, b.turma));
}

// Turmas oficiais da escola (definidas pelo administrador) e as já usadas pelo
// professor nos testes e nas respostas, para sugestões e filtros.
async function turmasConhecidas(professorId) {
  const { turmasEscola } = await definicoes.obter();
  const [testes] = await db.pool.query('SELECT turmas FROM testes WHERE professor_id = ?', [professorId]);
  const [respostas] = await db.pool.query(
    `SELECT DISTINCT r.turma FROM respostas r JOIN testes t ON t.id = r.teste_id
     WHERE t.professor_id = ?`,
    [professorId]
  );
  const vistas = new Map();
  const juntar = (turma) => {
    const chave = (turma || '').toLocaleLowerCase('pt-PT');
    if (turma && !vistas.has(chave)) vistas.set(chave, turma);
  };
  turmasEscola.forEach(juntar);
  testes.forEach((t) => turmasDoTeste(t).forEach(juntar));
  respostas.forEach((r) => juntar(r.turma));
  return [...vistas.values()].sort(compararTurmas);
}

async function obterTesteDoProfessor(id, professorId) {
  const [testes] = await db.pool.query(
    'SELECT * FROM testes WHERE id = ? AND professor_id = ? LIMIT 1',
    [id, professorId]
  );
  const teste = testes[0];
  if (teste) {
    teste.perguntas = db.parseJson(teste.perguntas);
    teste.turmas = turmasDoTeste(teste);
  }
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
  const todas = respostasRows.map((r) => ({
    ...r,
    alunoNome: r.aluno_nome,
    enviadoEm: r.enviado_em
  }));

  // Filtro por turma (?turma=...). As turmas do teste aparecem sempre, mesmo sem respostas.
  const turmaFiltro = typeof request.query.turma === 'string' ? request.query.turma : '';
  const respostas = turmaFiltro ? todas.filter((r) => r.turma === turmaFiltro) : todas;
  const porTurma = agruparPorTurma(todas);
  for (const turma of teste.turmas) {
    if (!porTurma.some((g) => g.turma === turma)) porTurma.push({ turma, total: 0 });
  }
  porTurma.sort((a, b) => compararTurmas(a.turma, b.turma));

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
    totalRespostas: todas.length,
    porTurma,
    turmaFiltro,
    estatisticas,
    linkTeste: `${request.protocol}://${request.host}/t/${teste.id}`,
    config: extra.config || valoresFormulario(teste),
    sugestoesTurmas: await turmasConhecidas(request.usuario.id),
    erroConfig: extra.erroConfig || null,
    aviso: extra.aviso || null
  });
}

async function professorRoutes(fastify) {
  fastify.addHook('preHandler', requireRole(['professor', 'admin']));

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
      turmas: turmasDoTeste(teste),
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
      config: valoresFormulario(null),
      sugestoesTurmas: await turmasConhecidas(request.usuario.id)
    });
  });

  fastify.post('/testes/novo', async (request, reply) => {
    const { titulo, descricao } = request.body;
    const perguntasBody = request.body.perguntas;
    const voltarComErro = async (erro) => reply.view('professor/novo-teste.ejs', {
      usuario: request.usuario,
      erro,
      valores: request.body,
      config: valoresFormulario(request.body),
      sugestoesTurmas: await turmasConhecidas(request.usuario.id)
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
         (id, professor_id, titulo, descricao, perguntas, turmas, abre_em, fecha_em,
          baralhar_perguntas, uma_por_vez, mostrar_resultado, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [teste.id, teste.professorId, teste.titulo, teste.descricao, JSON.stringify(perguntas),
        JSON.stringify(config.turmas), config.abreEm, config.fechaEm,
        config.baralharPerguntas ? 1 : 0, config.umaPorVez ? 1 : 0, config.mostrarResultado, new Date()]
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
       SET turmas = ?, abre_em = ?, fecha_em = ?, baralhar_perguntas = ?, uma_por_vez = ?, mostrar_resultado = ?
       WHERE id = ? AND professor_id = ?`,
      [JSON.stringify(config.turmas), config.abreEm, config.fechaEm, config.baralharPerguntas ? 1 : 0,
        config.umaPorVez ? 1 : 0, config.mostrarResultado, teste.id, request.usuario.id]
    );
    return reply.redirect(`/professor/testes/${teste.id}?guardado=1`);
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
    const q = request.query || {};
    const filtros = {
      turma: typeof q.turma === 'string' ? q.turma : '',
      teste: typeof q.teste === 'string' ? q.teste : '',
      ano: typeof q.ano === 'string' ? q.ano : ''
    };

    const [testesRows] = await db.pool.query(
      `SELECT id, titulo, criado_em, turmas, JSON_LENGTH(perguntas) AS total_perguntas
       FROM testes WHERE professor_id = ? ORDER BY criado_em DESC`,
      [request.usuario.id]
    );
    const testes = testesRows.map((t) => ({ ...t, turmas: turmasDoTeste(t) }));

    const [todas] = await db.pool.query(
      `SELECT r.id, r.teste_id, r.nota, r.total, r.enviado_em, r.aluno_nome, r.turma, r.ano_letivo,
              t.titulo AS teste_titulo
       FROM respostas r
       JOIN testes t ON t.id = r.teste_id
       WHERE t.professor_id = ?
       ORDER BY r.enviado_em DESC`,
      [request.usuario.id]
    );

    const respostas = todas.filter((r) =>
      (!filtros.turma || r.turma === filtros.turma)
      && (!filtros.teste || r.teste_id === filtros.teste)
      && (!filtros.ano || r.ano_letivo === filtros.ano));

    // Resumo por teste (respeita os filtros de turma e ano letivo).
    const resumoPorTeste = testes
      .filter((t) => !filtros.teste || t.id === filtros.teste)
      .filter((t) => !filtros.turma || t.turmas.includes(filtros.turma) || respostas.some((r) => r.teste_id === t.id))
      .map((t) => {
        const lista = respostas.filter((r) => r.teste_id === t.id);
        return { ...t, respostas: lista.length, estat: agregar(lista) };
      });

    const anos = [...new Set(todas.map((r) => r.ano_letivo))].sort().reverse();

    return reply.view('professor/relatorios.ejs', {
      usuario: request.usuario,
      filtros,
      temFiltros: !!(filtros.turma || filtros.teste || filtros.ano),
      opcoes: {
        turmas: await turmasConhecidas(request.usuario.id),
        testes,
        anos
      },
      geral: agregar(respostas),
      porTurma: agruparPorTurma(respostas),
      resumoPorTeste,
      respostas
    });
  });
}

module.exports = professorRoutes;
