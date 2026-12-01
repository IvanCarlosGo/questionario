const { nanoid } = require('nanoid');
const db = require('../db');
const {
  TOLERANCIA_FECHO_MS,
  estadoTeste,
  resultadoVisivel,
  baralhar,
  turmasDoTeste
} = require('../configuracoes');
const { anoLetivoAutomatico } = require('../definicoes');

// Rotas públicas: o aluno chega aqui pelo link que o professor partilha
// (/t/:id) e não precisa de conta.

// Ano letivo definido pelo administrador ou, por omissão, calculado pela data.

function anoLetivoAtual(request) {
  return (request.definicoes && request.definicoes.anoLetivo) || anoLetivoAutomatico();
}

function cookieResposta(testeId) {
  return `resposta_${testeId}`;
}

async function obterTeste(id) {
  const [testes] = await db.pool.query('SELECT * FROM testes WHERE id = ? LIMIT 1', [id]);
  const teste = testes[0];
  if (teste) {
    teste.perguntas = db.parseJson(teste.perguntas);
    teste.turmas = turmasDoTeste(teste);
  }
  return teste;
}

async function respostaAnterior(request, testeId) {
  const id = request.cookies[cookieResposta(testeId)];
  if (!id) return null;
  const [rows] = await db.pool.query(
    'SELECT id FROM respostas WHERE id = ? AND teste_id = ? LIMIT 1',
    [id, testeId]
  );
  return rows[0] ? rows[0].id : null;
}

function naoEncontrado(reply) {
  return reply.code(404).view('erro.ejs', {
    titulo: 'Teste não encontrado',
    mensagem: 'Este teste não existe ou foi removido. Confirme o link com o seu professor.',
    usuario: null
  });
}

function indisponivel(reply, teste, estado) {
  return reply.view('aluno/indisponivel.ejs', {
    usuario: null,
    teste,
    estado,
    // Para a contagem decrescente até à abertura.
    abreDaquiMs: teste.abre_em ? new Date(teste.abre_em).getTime() - Date.now() : null
  });
}

function mostrarTeste(reply, teste, { erro = null, valores, marcadas = {} }) {
  const perguntas = teste.baralhar_perguntas ? baralhar(teste.perguntas) : teste.perguntas;
  return reply.view('aluno/fazer-teste.ejs', {
    usuario: null,
    teste: { ...teste, perguntas },
    erro,
    valores,
    marcadas,
    fechaDaquiMs: teste.fecha_em ? new Date(teste.fecha_em).getTime() - Date.now() : null
  });
}

async function alunoRoutes(fastify) {
  fastify.get('/:id', async (request, reply) => {
    const teste = await obterTeste(request.params.id);
    if (!teste) return naoEncontrado(reply);

    // Se este browser já submeteu o teste, mostra o resultado em vez de o repetir.
    const anterior = await respostaAnterior(request, teste.id);
    if (anterior) return reply.redirect(`/t/${teste.id}/resultado/${anterior}`);

    const estado = estadoTeste(teste);
    if (estado !== 'aberto') return indisponivel(reply, teste, estado);

    return mostrarTeste(reply, teste, {
      valores: { aluno_nome: '', turma: '', ano_letivo: anoLetivoAtual(request) }
    });
  });

  fastify.post('/:id', async (request, reply) => {
    const teste = await obterTeste(request.params.id);
    if (!teste) return naoEncontrado(reply);

    const anterior = await respostaAnterior(request, teste.id);
    if (anterior) return reply.redirect(`/t/${teste.id}/resultado/${anterior}`);

    const estado = estadoTeste(teste, new Date(), TOLERANCIA_FECHO_MS);
    if (estado !== 'aberto') return indisponivel(reply, teste, estado);

    const body = request.body || {};
    // Submissão automática quando o tempo acaba: guarda mesmo com campos em falta.
    const automatica = body.automatica === '1';
    let alunoNome = (body.aluno_nome || '').trim();
    let turma = (body.turma || '').trim();
    let anoLetivo = (body.ano_letivo || '').trim();
    const respostasBody = body.respostas && typeof body.respostas === 'object' ? body.respostas : {};

    // Quando o professor definiu as turmas, só aceita uma delas.
    const turmaInvalida = turma && teste.turmas.length > 0 && !teste.turmas.includes(turma);
    if (turmaInvalida) turma = '';

    if (!alunoNome || !turma || !anoLetivo) {
      if (!automatica) {
        return mostrarTeste(reply, teste, {
          erro: turmaInvalida ? 'Escolha a sua turma da lista.' : 'Preencha o nome, a turma e o ano letivo.',
          valores: { aluno_nome: alunoNome, turma, ano_letivo: anoLetivo || anoLetivoAtual(request) },
          marcadas: respostasBody
        });
      }
      alunoNome = alunoNome || '(sem nome)';
      turma = turma || '—';
      anoLetivo = anoLetivo || anoLetivoAtual(request);
    }

    let nota = 0;
    const respostasDadas = teste.perguntas.map((pergunta) => {
      const escolhida = respostasBody[pergunta.id];
      const escolhidaIndex = escolhida === undefined ? null : parseInt(escolhida, 10);
      if (escolhidaIndex === pergunta.respostaCorreta) nota += 1;
      return { perguntaId: pergunta.id, escolhida: Number.isNaN(escolhidaIndex) ? null : escolhidaIndex };
    });

    const id = nanoid();
    await db.pool.query(
      `INSERT INTO respostas (id, teste_id, aluno_nome, turma, ano_letivo, respostas_dadas, nota, total, enviado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        teste.id,
        alunoNome.slice(0, 255),
        turma.slice(0, 50),
        anoLetivo.slice(0, 20),
        JSON.stringify(respostasDadas),
        nota,
        teste.perguntas.length,
        new Date()
      ]
    );

    reply.setCookie(cookieResposta(teste.id), id, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 365
    });
    return reply.redirect(`/t/${teste.id}/resultado/${id}`);
  });

  fastify.get('/:id/resultado/:respostaId', async (request, reply) => {
    const [rows] = await db.pool.query(
      'SELECT * FROM respostas WHERE id = ? AND teste_id = ? LIMIT 1',
      [request.params.respostaId, request.params.id]
    );
    const resposta = rows[0];
    if (!resposta) {
      return reply.code(404).view('erro.ejs', {
        titulo: 'Resultado não encontrado',
        mensagem: 'Este resultado não existe.',
        usuario: null
      });
    }
    resposta.respostasDadas = db.parseJson(resposta.respostas_dadas);
    resposta.enviadoEm = resposta.enviado_em;

    const teste = await obterTeste(resposta.teste_id);
    if (!teste) return naoEncontrado(reply);

    const linkResultado = `${request.protocol}://${request.host}/t/${teste.id}/resultado/${resposta.id}`;

    if (!resultadoVisivel(teste)) {
      return reply.view('aluno/entregue.ejs', { usuario: null, teste, resposta, linkResultado });
    }

    const detalhes = teste.perguntas.map((pergunta) => {
      const respostaDada = resposta.respostasDadas.find((r) => r.perguntaId === pergunta.id);
      return {
        enunciado: pergunta.enunciado,
        opcoes: pergunta.opcoes,
        respostaCorreta: pergunta.respostaCorreta,
        escolhida: respostaDada ? respostaDada.escolhida : null
      };
    });

    return reply.view('aluno/resultado.ejs', {
      usuario: null,
      teste,
      resposta,
      detalhes
    });
  });
}

module.exports = alunoRoutes;
