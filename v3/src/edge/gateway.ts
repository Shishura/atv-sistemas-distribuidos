import { credentials } from '@grpc/grpc-js';
import { createServer, type Socket } from 'node:net';
import { parseArgs } from 'node:util';
import { endereco, executar, inteiro, listaEnderecos, obrigatorio } from '../compartilhado/config';
import { ehLeitura, enviarJson, receberJson, saoMedias, type Leitura, type ResumoJanela } from '../compartilhado/protocolo';
import { chamar, ServicoMedias } from '../compartilhado/rpc';
import { conectarTcp } from '../compartilhado/tcp';

interface LoteTalhao {
  talhaoId: string;
  inicioJanela: string;
  fimJanela: string;
  leituras: Leitura[];
}

executar(() => {
  const { values } = parseArgs({ options: {
    id: { type: 'string' },
    plots: { type: 'string' },
    average: { type: 'string', default: '127.0.0.1:5000' },
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '6001' },
    'window-ms': { type: 'string', default: '60000' },
  } });
  const gatewayId = obrigatorio(values.id, '--id');
  const talhoes = listaEnderecos(values.plots, '--plots');
  const destinoMedias = endereco(values.average);
  const porta = inteiro(values.port, '--port', 1, 65535);
  const intervalo = inteiro(values['window-ms'], '--window-ms', 100, 2_147_483_647);
  const medias = new ServicoMedias(`${destinoMedias.host}:${destinoMedias.port}`, credentials.createInsecure());
  const leiturasPorTalhao = new Map<string, Leitura[]>();
  const pendentes: LoteTalhao[] = [];
  const conexoesFog = new Set<Socket>();
  let processando = false;

  async function processarLotes(): Promise<void> {
    if (processando) return;
    processando = true;
    try {
      // Cada lote que falhar volta para o fim da fila, sem parar os outros talhões.
      for (const lote of pendentes.splice(0)) {
        try {
          const resultado = await chamar(medias.calcular.bind(medias), { leituras: lote.leituras });
          if (!saoMedias(resultado)) throw new Error('Médias inválidas.');
          const resumo: ResumoJanela = {
            gatewayId,
            talhaoId: lote.talhaoId,
            inicioJanela: lote.inicioJanela,
            fimJanela: lote.fimJanela,
            quantidadeLeituras: lote.leituras.length,
            ...resultado,
          };
          console.log(`[${gatewayId}] Médias de ${lote.talhaoId}:`, resumo);
          for (const fog of conexoesFog) enviarJson(fog, resumo);
          if (!conexoesFog.size) console.log(`[${gatewayId}] Nenhuma Fog conectada para receber a janela.`);
        } catch (erro) {
          pendentes.push(lote);
          console.error(`[${gatewayId}] Lote de ${lote.talhaoId} pendente para nova tentativa:`, erro);
        }
      }
    } finally {
      processando = false;
    }
  }

  const servidor = createServer((socket) => {
    conexoesFog.add(socket);
    console.log(`[${gatewayId}] Fog conectada: ${socket.remoteAddress}:${socket.remotePort}.`);
    socket.on('close', () => conexoesFog.delete(socket));
    socket.on('error', (erro) => console.error(`[${gatewayId}] Conexão com Fog: ${erro.message}`));
  });
  servidor.on('error', (erro) => {
    console.error(`[${gatewayId}] ${erro.message}`);
    process.exitCode = 1;
  });

  servidor.listen(porta, values.host, () => {
    console.log(`[${gatewayId}] TCP em ${values.host}:${porta}, janela de ${intervalo} ms.`);
    for (const talhao of talhoes) {
      conectarTcp(talhao, 'talhão', (socket) => receberJson(socket, (mensagem) => {
        if (!ehLeitura(mensagem)) {
          console.error(`[${gatewayId}] Leitura de ${talhao.host}:${talhao.port} inválida.`);
          return;
        }
        const grupo = leiturasPorTalhao.get(mensagem.talhaoId) ?? [];
        grupo.push(mensagem);
        leiturasPorTalhao.set(mensagem.talhaoId, grupo);
        console.log(`[${gatewayId}] Leitura recebida:`, mensagem);
      }));
    }

    let inicioJanela = new Date().toISOString();
    setInterval(() => {
      const fimJanela = new Date().toISOString();
      for (const [talhaoId, leituras] of leiturasPorTalhao) {
        pendentes.push({ talhaoId, inicioJanela, fimJanela, leituras });
      }
      leiturasPorTalhao.clear();
      inicioJanela = fimJanela;
      void processarLotes();
    }, intervalo);
    setInterval(() => {
      if (pendentes.length) void processarLotes();
    }, 2000);
  });
});
