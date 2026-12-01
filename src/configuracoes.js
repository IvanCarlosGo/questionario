// Configurações de um teste: horário, ordem das perguntas, modo de
// apresentação e quando o aluno vê o resultado.

// Tolerância para submissões que chegam pouco depois do fecho
// (por exemplo, o aluno carregou em "Submeter" no último segundo).
const TOLERANCIA_FECHO_MS = 2 * 60 * 1000;

function doisDigitos(n) {
  return String(n).padStart(2, '0');
}

// Date -> valor de <input type="datetime-local"> (hora local do servidor).
function paraInputDatetime(data) {
  if (!data) return '';
  const d = new Date(data);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}T${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
}

// Valor de <input type="datetime-local"> -> Date (interpretado na hora local).
function deInputDatetime(valor) {
  const texto = (valor || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(texto)) return null;
  const d = new Date(texto);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatarDataHora(data) {
  if (!data) return '';
  return new Date(data).toLocaleString('pt-PT', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

const MAX_TURMAS = 30;
const MAX_TAMANHO_TURMA = 50;

// Lista de turmas sem vazios nem repetidos (ignorando maiúsculas/espaços).
function normalizarTurmas(valor, max = MAX_TURMAS) {
  let lista = [];
  if (Array.isArray(valor)) lista = valor;
  else if (valor && typeof valor === 'object') lista = Object.values(valor);
  else if (typeof valor === 'string') lista = valor.split(/[,;\n]/);

  const vistas = new Set();
  const turmas = [];
  for (const item of lista) {
    const turma = String(item || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TAMANHO_TURMA);
    const chave = turma.toLocaleLowerCase('pt-PT');
    if (turma && !vistas.has(chave)) {
      vistas.add(chave);
      turmas.push(turma);
    }
  }
  return turmas.slice(0, max);
}

function turmasDoTeste(teste) {
  const valor = teste.turmas;
  const lista = typeof valor === 'string' ? JSON.parse(valor) : valor;
  return Array.isArray(lista) ? lista : [];
}

// Lê as configurações enviadas pelo formulário do professor.
function lerConfiguracoes(body) {
  const abreEm = deInputDatetime(body.abre_em);
  const fechaEm = deInputDatetime(body.fecha_em);
  const config = {
    turmas: normalizarTurmas(body.turmas),
    abreEm,
    fechaEm,
    baralharPerguntas: body.baralhar_perguntas === '1',
    umaPorVez: body.uma_por_vez === '1',
    mostrarResultado: body.mostrar_resultado === 'depois' ? 'depois' : 'imediato'
  };

  let erro = null;
  if (config.turmas.length === 0) erro = 'Indique pelo menos uma turma a que o teste se destina.';
  else if ((body.abre_em || '').trim() && !abreEm) erro = 'A data de abertura não é válida.';
  else if ((body.fecha_em || '').trim() && !fechaEm) erro = 'A data de fecho não é válida.';
  else if (abreEm && fechaEm && fechaEm <= abreEm) erro = 'A data de fecho tem de ser depois da data de abertura.';

  return { config, erro };
}

// Valores para preencher o formulário de configurações.
function valoresFormulario(origem) {
  if (!origem) {
    return { turmas: [], abre_em: '', fecha_em: '', baralhar_perguntas: false, uma_por_vez: false, mostrar_resultado: 'imediato' };
  }
  // Linha da base de dados
  if ('resultado_publicado' in origem) {
    return {
      turmas: turmasDoTeste(origem),
      abre_em: paraInputDatetime(origem.abre_em),
      fecha_em: paraInputDatetime(origem.fecha_em),
      baralhar_perguntas: !!origem.baralhar_perguntas,
      uma_por_vez: !!origem.uma_por_vez,
      mostrar_resultado: origem.mostrar_resultado
    };
  }
  // Corpo de um formulário submetido com erro
  return {
    turmas: normalizarTurmas(origem.turmas),
    abre_em: origem.abre_em || '',
    fecha_em: origem.fecha_em || '',
    baralhar_perguntas: origem.baralhar_perguntas === '1',
    uma_por_vez: origem.uma_por_vez === '1',
    mostrar_resultado: origem.mostrar_resultado === 'depois' ? 'depois' : 'imediato'
  };
}

// 'agendado' (ainda não abriu), 'aberto' ou 'fechado'.
function estadoTeste(teste, agora = new Date(), toleranciaMs = 0) {
  if (teste.abre_em && agora < new Date(teste.abre_em)) return 'agendado';
  if (teste.fecha_em && agora.getTime() > new Date(teste.fecha_em).getTime() + toleranciaMs) return 'fechado';
  return 'aberto';
}

function resultadoVisivel(teste) {
  return teste.mostrar_resultado !== 'depois' || !!teste.resultado_publicado;
}

function baralhar(lista) {
  const copia = lista.slice();
  for (let i = copia.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

module.exports = {
  TOLERANCIA_FECHO_MS,
  paraInputDatetime,
  formatarDataHora,
  lerConfiguracoes,
  normalizarTurmas,
  turmasDoTeste,
  valoresFormulario,
  estadoTeste,
  resultadoVisivel,
  baralhar
};
