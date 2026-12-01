require('dotenv').config();
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'questionario',
  password: process.env.DB_PASSWORD || 'questionario',
  database: process.env.DB_NAME || 'questionario',
  waitForConnections: true,
  connectionLimit: 10
});

const TABELAS = [
  `CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(32) PRIMARY KEY,
    nome VARCHAR(255) NOT NULL,
    username VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('professor', 'aluno', 'admin') NOT NULL,
    ativo TINYINT(1) NOT NULL DEFAULT 1,
    criado_em DATETIME NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS definicoes (
    chave VARCHAR(64) PRIMARY KEY,
    valor TEXT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS testes (
    id VARCHAR(32) PRIMARY KEY,
    professor_id VARCHAR(32) NOT NULL,
    titulo VARCHAR(255) NOT NULL,
    descricao TEXT,
    perguntas JSON NOT NULL,
    turmas JSON NULL,
    abre_em DATETIME NULL,
    fecha_em DATETIME NULL,
    baralhar_perguntas TINYINT(1) NOT NULL DEFAULT 0,
    uma_por_vez TINYINT(1) NOT NULL DEFAULT 0,
    mostrar_resultado ENUM('imediato', 'depois') NOT NULL DEFAULT 'imediato',
    resultado_publicado TINYINT(1) NOT NULL DEFAULT 0,
    criado_em DATETIME NOT NULL,
    FOREIGN KEY (professor_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS respostas (
    id VARCHAR(32) PRIMARY KEY,
    teste_id VARCHAR(32) NOT NULL,
    aluno_nome VARCHAR(255) NOT NULL,
    turma VARCHAR(50) NOT NULL,
    ano_letivo VARCHAR(20) NOT NULL,
    respostas_dadas JSON NOT NULL,
    nota INT NOT NULL,
    total INT NOT NULL,
    enviado_em DATETIME NOT NULL,
    FOREIGN KEY (teste_id) REFERENCES testes(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
];

async function colunasDe(tabela) {
  const [colunas] = await pool.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [tabela]
  );
  return new Set(colunas.map((c) => c.COLUMN_NAME));
}

async function adicionarColunas(tabela, existentes, novas) {
  for (const [nome, definicao] of novas) {
    if (!existentes.has(nome)) {
      await pool.query(`ALTER TABLE ${tabela} ADD COLUMN ${nome} ${definicao}`);
    }
  }
}

// Atualiza bases de dados criadas por versões anteriores da aplicação.
async function migrar() {
  // Papel de administrador e contas ativas/inativas.
  await pool.query("ALTER TABLE users MODIFY role ENUM('professor', 'aluno', 'admin') NOT NULL");
  await adicionarColunas('users', await colunasDe('users'), [
    ['ativo', 'TINYINT(1) NOT NULL DEFAULT 1']
  ]);

  // Configurações dos testes.
  await adicionarColunas('testes', await colunasDe('testes'), [
    ['turmas', 'JSON NULL'],
    ['abre_em', 'DATETIME NULL'],
    ['fecha_em', 'DATETIME NULL'],
    ['baralhar_perguntas', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['uma_por_vez', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['mostrar_resultado', "ENUM('imediato', 'depois') NOT NULL DEFAULT 'imediato'"],
    ['resultado_publicado', 'TINYINT(1) NOT NULL DEFAULT 0']
  ]);

  // Os alunos deixaram de ter conta: a identificação vai na própria resposta.
  const existentes = await colunasDe('respostas');
  await adicionarColunas('respostas', existentes, [
    ['aluno_nome', "VARCHAR(255) NOT NULL DEFAULT ''"],
    ['turma', "VARCHAR(50) NOT NULL DEFAULT ''"],
    ['ano_letivo', "VARCHAR(20) NOT NULL DEFAULT ''"]
  ]);

  if (existentes.has('aluno_id')) {
    await pool.query('ALTER TABLE respostas MODIFY aluno_id VARCHAR(32) NULL');
    await pool.query(
      `UPDATE respostas r JOIN users u ON u.id = r.aluno_id
       SET r.aluno_nome = u.nome WHERE r.aluno_nome = ''`
    );
  }
}

async function aguardarLigacao(tentativas = 20, intervaloMs = 1500) {
  for (let i = 1; i <= tentativas; i += 1) {
    try {
      const conn = await pool.getConnection();
      conn.release();
      return;
    } catch (err) {
      if (i === tentativas) throw err;
      console.log(`A aguardar pelo MySQL (tentativa ${i}/${tentativas})...`);
      await new Promise((resolve) => setTimeout(resolve, intervaloMs));
    }
  }
}

async function initSchema() {
  await aguardarLigacao();
  for (const sql of TABELAS) {
    await pool.query(sql);
  }
  await migrar();
}

function parseJson(valor) {
  if (valor === null || valor === undefined) return valor;
  return typeof valor === 'string' ? JSON.parse(valor) : valor;
}

module.exports = { pool, initSchema, parseJson };
