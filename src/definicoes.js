// Definições gerais da aplicação, geridas pelo administrador.
const db = require('./db');

const PADRAO = {
  nome_escola: '',
  ano_letivo: '',
  turmas_escola: '[]',
  registo_aberto: '0'
};

async function obter() {
  const [rows] = await db.pool.query('SELECT chave, valor FROM definicoes');
  const valores = { ...PADRAO };
  rows.forEach((r) => { valores[r.chave] = r.valor; });

  let turmas = [];
  try {
    turmas = JSON.parse(valores.turmas_escola);
  } catch (err) {
    turmas = [];
  }

  return {
    nomeEscola: valores.nome_escola,
    anoLetivo: valores.ano_letivo,
    turmasEscola: Array.isArray(turmas) ? turmas : [],
    registoAberto: valores.registo_aberto === '1'
  };
}

async function guardar({ nomeEscola, anoLetivo, turmasEscola, registoAberto }) {
  const pares = [
    ['nome_escola', nomeEscola],
    ['ano_letivo', anoLetivo],
    ['turmas_escola', JSON.stringify(turmasEscola)],
    ['registo_aberto', registoAberto ? '1' : '0']
  ];
  for (const [chave, valor] of pares) {
    await db.pool.query(
      'INSERT INTO definicoes (chave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)',
      [chave, valor]
    );
  }
}

function anoLetivoAutomatico() {
  const agora = new Date();
  const ano = agora.getFullYear();
  // O ano letivo começa em setembro.
  return agora.getMonth() >= 8 ? `${ano}/${ano + 1}` : `${ano - 1}/${ano}`;
}

module.exports = { obter, guardar, anoLetivoAutomatico };
