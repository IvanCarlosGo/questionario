function requireLogin(request, reply, done) {
  if (!request.session.get('userId')) {
    return reply.redirect('/login');
  }
  done();
}

function requireRole(role) {
  return function (request, reply, done) {
    if (!request.session.get('userId')) {
      return reply.redirect('/login');
    }
    if (request.session.get('role') !== role) {
      return reply.code(403).view('erro.ejs', {
        titulo: 'Acesso negado',
        mensagem: 'Não tem permissão para aceder a esta página.',
        usuario: request.usuario
      });
    }
    done();
  };
}

module.exports = { requireLogin, requireRole };
