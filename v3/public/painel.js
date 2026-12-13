const historico = document.querySelector('#historico');
const statusPainel = document.querySelector('#status');
const modo = document.body.dataset.modo;
const dataHora = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
let consultando = false;

document.querySelector('#origem').textContent = document.body.dataset.origem === 'fog' ? 'Histórico local da Fog' : 'Histórico da nuvem';
document.getElementById(modo).setAttribute('aria-current', 'page');

function elemento(tag, texto, classe) {
  const item = document.createElement(tag);
  if (texto !== undefined) item.textContent = texto;
  if (classe) item.className = classe;
  return item;
}

function campos(evento) {
  const instante = new Date(evento.fimJanela);
  return [
    Number.isNaN(instante.valueOf()) ? evento.fimJanela : dataHora.format(instante),
    `${evento.gatewayId} / ${evento.talhaoId}`,
    `${numero.format(evento.temperaturaMediaC)} °C`,
    `${numero.format(evento.umidadeMediaPercentual)}%`,
    `${numero.format(evento.chuvaMediaMmPorHora)} mm/h`,
    evento.alertas.map((alerta) => alerta.mensagem).join(' · ') || 'Sem alerta',
    evento.atuacao ? `Irrigação ${evento.atuacao.estado}` : 'Sem confirmação',
  ];
}

function montarTabela(eventos) {
  const area = elemento('div', undefined, 'tabela');
  const tabela = document.createElement('table');
  const cabecalho = tabela.createTHead().insertRow();
  for (const titulo of ['Horário', 'Gateway / talhão', 'Temperatura', 'Umidade', 'Chuva', 'Alertas', 'Atuador']) {
    const coluna = elemento('th', titulo);
    coluna.scope = 'col';
    cabecalho.append(coluna);
  }
  const corpo = tabela.createTBody();
  for (const evento of eventos) {
    const linha = corpo.insertRow();
    campos(evento).forEach((texto, i) => linha.append(elemento('td', texto, i === 5 && evento.alertas.length ? 'alerta' : '')));
  }
  area.append(tabela);
  return area;
}

function montarCartoes(eventos) {
  const area = elemento('div', undefined, 'cartoes');
  for (const evento of eventos) {
    const [hora, origem, temperatura, umidade, chuva, alerta, atuador] = campos(evento);
    const cartao = document.createElement('article');
    cartao.append(
      elemento('h3', origem),
      elemento('p', hora),
      elemento('p', `Temperatura ${temperatura} · Umidade ${umidade} · Chuva ${chuva}`),
      elemento('p', alerta, evento.alertas.length ? 'alerta' : ''),
      elemento('p', atuador),
    );
    area.append(cartao);
  }
  return area;
}

async function atualizar() {
  if (consultando) return;
  consultando = true;
  try {
    const resposta = await fetch('/api/eventos?limite=30');
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    const eventos = await resposta.json();
    historico.replaceChildren(modo === 'mobile' ? montarCartoes(eventos) : montarTabela(eventos));
    statusPainel.textContent = eventos.length ? '' : 'Aguardando a primeira janela.';
  } catch {
    statusPainel.textContent = 'Falha ao consultar o histórico. Tentando novamente.';
  } finally {
    consultando = false;
  }
}

document.querySelector('#atualizar').addEventListener('click', atualizar);
void atualizar();
setInterval(atualizar, 5000);
