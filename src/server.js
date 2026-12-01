const path = require('path');
const fastify = require('fastify')({ logger: true });
const configuracoes = require('./configuracoes');

const PORT = process.env.PORT || 3500;
const SESSION_SECRET = process.env.SESSION_SECRET || 'chave-secreta-de-desenvolvimento-com-32-chars';

async function main() {
  const qs = require('qs');
  await fastify.register(require('@fastify/formbody'), {
    parser: (str) => qs.parse(str)
  });
  await fastify.register(require('@fastify/static'), {
    root: path.join(__dirname, '..', 'public'),
    prefix: '/public/'
  });
  await fastify.register(require('@fastify/view'), {
    engine: { ejs: require('ejs') },
    root: path.join(__dirname, 'views'),
    viewExt: 'ejs',
    defaultContext: {
      formatarDataHora: configuracoes.formatarDataHora,
      estadoTeste: configuracoes.estadoTeste
    }
  });
  await fastify.register(require('@fastify/cookie'));
  await fastify.register(require('@fastify/session'), {
    secret: SESSION_SECRET,
    cookie: { secure: false, maxAge: 1000 * 60 * 60 * 8 },
    saveUninitialized: false
  });

  const db = require('./db');
  const definicoes = require('./definicoes');
  await db.initSchema();
  await require('./utilizadores').garantirAdmin(fastify.log);

  fastify.addHook('preHandler', async (request, reply) => {
    if (request.url.startsWith('/public/')) return;

    const userId = request.session.get('userId');
    request.usuario = null;
    if (userId) {
      // Contas desativadas perdem o acesso de imediato.
      const [rows] = await db.pool.query(
        "SELECT * FROM users WHERE id = ? AND role IN ('professor', 'admin') AND ativo = 1 LIMIT 1",
        [userId]
      );
      request.usuario = rows[0] || null;
    }

    // Disponível em todas as vistas (nome da escola, registo aberto, ...).
    request.definicoes = await definicoes.obter();
    reply.locals = { ...(reply.locals || {}), definicoes: request.definicoes };
  });

  fastify.register(require('./routes/auth'));
  fastify.register(require('./routes/professor'), { prefix: '/professor' });
  fastify.register(require('./routes/admin'), { prefix: '/admin' });
  fastify.register(require('./routes/aluno'), { prefix: '/t' });

  fastify.get('/', async (request, reply) => {
    if (!request.usuario) return reply.redirect('/login');
    return reply.redirect(request.usuario.role === 'admin' ? '/admin' : '/professor');
  });

  try {
    await fastify.listen({ port: PORT, host: '0.0.0.0' });
    console.log(`Servidor a correr em http://localhost:${PORT}`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

main();
