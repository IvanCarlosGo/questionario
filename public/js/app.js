(function () {
  // Botões "Copiar link": data-copiar contém um caminho (/t/abc) ou o seletor
  // de um campo (#link-teste) cujo valor deve ser copiado.
  function textoParaCopiar(alvo) {
    if (alvo.charAt(0) === '#') {
      var campo = document.querySelector(alvo);
      return campo ? campo.value : '';
    }
    return window.location.origin + alvo;
  }

  function copiar(texto) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(texto);
    }
    var area = document.createElement('textarea');
    area.value = texto;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    document.body.removeChild(area);
    return Promise.resolve();
  }

  document.addEventListener('click', function (event) {
    var botao = event.target.closest('[data-copiar]');
    if (!botao) return;
    var rotulo = botao.querySelector('.rotulo');
    var original = rotulo ? rotulo.textContent : null;
    copiar(textoParaCopiar(botao.getAttribute('data-copiar'))).then(function () {
      botao.classList.add('copiado');
      if (rotulo) rotulo.textContent = 'Copiado!';
      setTimeout(function () {
        botao.classList.remove('copiado');
        if (rotulo) rotulo.textContent = original;
      }, 1800);
    });
  });
})();
