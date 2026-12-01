(function () {
  const container = document.getElementById('perguntas-container');
  const perguntaTemplate = document.getElementById('template-pergunta');
  const opcaoTemplate = document.getElementById('template-opcao');
  const btnAddPergunta = document.getElementById('btn-add-pergunta');
  const resumo = document.getElementById('resumo-perguntas');

  function adicionarOpcao(opcoesContainer, focar) {
    const node = opcaoTemplate.content.cloneNode(true);
    const input = node.querySelector('.input-opcao');
    opcoesContainer.appendChild(node);
    renumerar();
    if (focar) input.focus();
  }

  function adicionarPergunta(focar) {
    const node = perguntaTemplate.content.cloneNode(true);
    const bloco = node.querySelector('.pergunta-bloco');
    container.appendChild(node);
    const opcoesContainer = bloco.querySelector('.opcoes-container');
    adicionarOpcao(opcoesContainer);
    adicionarOpcao(opcoesContainer);
    if (focar) {
      bloco.scrollIntoView({ behavior: 'smooth', block: 'center' });
      bloco.querySelector('.input-enunciado').focus({ preventScroll: true });
    }
  }

  function renumerar() {
    const blocos = container.querySelectorAll('.pergunta-bloco');
    blocos.forEach((bloco, i) => {
      bloco.querySelector('.pergunta-numero').textContent = String(i + 1);
      bloco.querySelector('.input-enunciado').name = `perguntas[${i}][enunciado]`;

      const linhas = bloco.querySelectorAll('.opcao-linha');
      linhas.forEach((linha, j) => {
        const letra = String.fromCharCode(65 + j);
        linha.querySelector('.radio-correta').name = `perguntas[${i}][respostaCorreta]`;
        linha.querySelector('.radio-correta').value = String(j);
        linha.querySelector('.input-opcao').name = `perguntas[${i}][opcoes][${j}]`;
        linha.querySelector('.input-opcao').placeholder = `Opção ${letra}`;
      });

      const podeRemoverOpcao = linhas.length > 2;
      linhas.forEach((linha) => {
        linha.querySelector('.btn-remover-opcao').disabled = !podeRemoverOpcao;
      });
    });

    const podeRemoverPergunta = blocos.length > 1;
    blocos.forEach((bloco) => {
      bloco.querySelector('.btn-remover-pergunta').disabled = !podeRemoverPergunta;
    });

    if (resumo) {
      resumo.textContent = blocos.length === 1 ? '1 pergunta' : `${blocos.length} perguntas`;
    }
  }

  btnAddPergunta.addEventListener('click', () => adicionarPergunta(true));

  container.addEventListener('click', (event) => {
    const addOpcao = event.target.closest('.btn-add-opcao');
    if (addOpcao) {
      const bloco = addOpcao.closest('.pergunta-bloco');
      adicionarOpcao(bloco.querySelector('.opcoes-container'), true);
      return;
    }

    const removerOpcao = event.target.closest('.btn-remover-opcao');
    if (removerOpcao) {
      const linha = removerOpcao.closest('.opcao-linha');
      if (linha.parentElement.querySelectorAll('.opcao-linha').length > 2) {
        linha.remove();
        renumerar();
      }
      return;
    }

    const removerPergunta = event.target.closest('.btn-remover-pergunta');
    if (removerPergunta && container.querySelectorAll('.pergunta-bloco').length > 1) {
      removerPergunta.closest('.pergunta-bloco').remove();
      renumerar();
    }
  });

  adicionarPergunta(false);
})();
