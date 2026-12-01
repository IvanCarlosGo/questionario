(function () {
  // Campo de turmas em etiquetas: Enter ou vírgula acrescenta, × remove,
  // Backspace num campo vazio remove a última.
  var ICONE_X = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';

  function chave(texto) {
    return texto.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-PT');
  }

  document.querySelectorAll('[data-turmas]').forEach(function (campo) {
    var chips = campo.querySelector('.turmas-chips');
    var input = campo.querySelector('.turmas-input');
    var form = campo.closest('form');

    function existentes() {
      return Array.prototype.map.call(chips.querySelectorAll('.chip'), function (c) {
        return c.getAttribute('data-turma');
      });
    }

    function atualizarSugestoes() {
      var atuais = existentes().map(chave);
      campo.querySelectorAll('[data-sugestao]').forEach(function (botao) {
        botao.hidden = atuais.indexOf(chave(botao.getAttribute('data-sugestao'))) !== -1;
      });
      var caixa = campo.querySelector('.turmas-sugestoes');
      if (caixa) caixa.hidden = !caixa.querySelector('[data-sugestao]:not([hidden])');
      input.placeholder = atuais.length ? 'Adicionar outra turma' : 'ex.: 9.º B — escreva e carregue Enter';
      input.setCustomValidity('');
    }

    function adicionar(texto) {
      // Várias turmas coladas de uma vez, separadas por vírgula, ponto e vírgula ou linha.
      if (/[,;\n]/.test(texto)) {
        texto.split(/[,;\n]/).forEach(adicionar);
        return;
      }
      var turma = texto.trim().replace(/\s+/g, ' ').slice(0, 50);
      if (!turma) return;
      if (existentes().map(chave).indexOf(chave(turma)) !== -1) return;

      var chip = document.createElement('span');
      chip.className = 'chip';
      chip.setAttribute('data-turma', turma);
      chip.appendChild(document.createTextNode(turma));

      var oculto = document.createElement('input');
      oculto.type = 'hidden';
      oculto.name = 'turmas[]';
      oculto.value = turma;
      chip.appendChild(oculto);

      var remover = document.createElement('button');
      remover.type = 'button';
      remover.className = 'chip-remover';
      remover.setAttribute('aria-label', 'Remover ' + turma);
      remover.innerHTML = ICONE_X;
      chip.appendChild(remover);

      chips.insertBefore(chip, input);
      atualizarSugestoes();
    }

    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
        event.preventDefault();
        adicionar(input.value);
        input.value = '';
      } else if (event.key === 'Backspace' && !input.value) {
        var ultimo = chips.querySelectorAll('.chip');
        if (ultimo.length) {
          ultimo[ultimo.length - 1].remove();
          atualizarSugestoes();
        }
      }
    });

    input.addEventListener('input', function () {
      input.setCustomValidity('');
    });

    input.addEventListener('blur', function () {
      if (input.value.trim()) {
        adicionar(input.value);
        input.value = '';
      }
    });

    chips.addEventListener('click', function (event) {
      var remover = event.target.closest('.chip-remover');
      if (remover) {
        remover.closest('.chip').remove();
        atualizarSugestoes();
        input.focus();
      } else if (event.target === chips) {
        input.focus();
      }
    });

    campo.addEventListener('click', function (event) {
      var sugestao = event.target.closest('[data-sugestao]');
      if (sugestao) adicionar(sugestao.getAttribute('data-sugestao'));
    });

    // Ao repor o formulário (ex.: "Cancelar"), volta às turmas iniciais.
    var iniciais = existentes();
    if (form) {
      form.addEventListener('reset', function () {
        chips.querySelectorAll('.chip').forEach(function (c) { c.remove(); });
        iniciais.forEach(adicionar);
        input.value = '';
        atualizarSugestoes();
      });
    }

    if (form) {
      form.addEventListener('submit', function (event) {
        if (input.value.trim()) {
          adicionar(input.value);
          input.value = '';
        }
        if (existentes().length === 0 && !campo.hasAttribute('data-opcional')) {
          event.preventDefault();
          event.stopImmediatePropagation();
          input.setCustomValidity('Indique pelo menos uma turma.');
          input.reportValidity();
          campo.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, true);
    }
  });
})();
