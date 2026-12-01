function requireLogin(request, reply, done) {
  if (!request.usuario) {
    return reply.redirect('/login');
  }
  done();
}

// Aceita um papel ou uma lista de papéis permitidos.
function requireRole(roles) {
  const permitidos = Array.isArray(roles) ? roles : [roles];
  return function (request, reply, done) {
    if (!request.usuario) {
      return reply.redirect('/login');
    }
    if (!permitidos.includes(request.usuario.role)) {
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
