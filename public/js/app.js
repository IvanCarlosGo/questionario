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

  // Janelas (<dialog>): [data-abrir="id"] abre, [data-fechar] fecha e descarta
  // alterações não guardadas, tal como Esc ou um clique fora da janela.
  function fecharDialogo(dialogo) {
    var form = dialogo.querySelector('form');
    if (form) form.reset();
    dialogo.close();
  }

  document.addEventListener('click', function (event) {
    var abrir = event.target.closest('[data-abrir]');
    if (abrir) {
      var alvo = document.getElementById(abrir.getAttribute('data-abrir'));
      if (alvo && alvo.showModal) alvo.showModal();
      return;
    }
    var fechar = event.target.closest('[data-fechar]');
    if (fechar) {
      fecharDialogo(fechar.closest('dialog'));
      return;
    }
    if (event.target.tagName === 'DIALOG') {
      fecharDialogo(event.target);
    }
  });

  document.querySelectorAll('dialog').forEach(function (dialogo) {
    dialogo.addEventListener('cancel', function (event) {
      event.preventDefault();
      fecharDialogo(dialogo);
    });
    if (dialogo.hasAttribute('data-abrir-ao-carregar')) dialogo.showModal();
  });

  // Mensagens de confirmação desaparecem sozinhas.
  document.querySelectorAll('.aviso-temporario').forEach(function (aviso) {
    setTimeout(function () { aviso.classList.add('a-sair'); }, 3000);
    setTimeout(function () { aviso.remove(); }, 3500);
  });
  if (window.location.search.indexOf('guardado=1') !== -1 && window.history.replaceState) {
    window.history.replaceState(null, '', window.location.pathname);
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
