import { credentials } from '@grpc/grpc-js';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { abrirBanco } from './banco';
import { endereco, executar, listaEnderecos, obrigatorio } from './config';
import { ehResumo, receberJson } from './protocolo';
import { chamar, ServicoAnomalias } from './rpc';
import { conectarTcp } from './tcp';

executar(() => {
  const { values } = parseArgs({ options: {
    gateways: { type: 'string' },
    anomaly: { type: 'string', default: '127.0.0.1:5001' },
    db: { type: 'string', default: 'data/smart-farm.sqlite' },
  } });
  const gateways = listaEnderecos(values.gateways, '--gateways');
  const destinoAnomalias = endereco(values.anomaly);
  const caminho = resolve(obrigatorio(values.db, '--db'));
  const banco = abrirBanco(caminho);
  const anomalias = new ServicoAnomalias(
    `${destinoAnomalias.host}:${destinoAnomalias.port}`, credentials.createInsecure(),
  );
  let analisando = false;

  async function analisarPendentes(): Promise<void> {
    if (analisando) return;
    analisando = true;
    try {
      for (const media of banco.mediasPendentes()) {
        const resultado = await chamar(anomalias.analisar.bind(anomalias), {
          umidadeMediaPercentual: media.umidade_percentual,
        });
        banco.concluirAnalise(media.id, resultado.alerta);
        if (resultado.alerta) {
          console.log(
            `[Fog] Irrigação simulada no talhão ${media.talhao_id} (gateway ${media.gateway_id}). ` +
            resultado.alerta.mensagem,
          );
        }
      }
    } catch (erro) {
      console.error('[Fog] Análise pendente. A Fog vai tentar novamente:', erro);
    } finally {
      analisando = false;
    }
  }

  console.log(`[Fog] Histórico em ${caminho}.`);
  for (const gateway of gateways) {
    conectarTcp(gateway, 'gateway', (socket) => receberJson(socket, (mensagem) => {
      if (!ehResumo(mensagem)) {
        console.error(`[Fog] Resumo de ${gateway.host}:${gateway.port} inválido.`);
        return;
      }
      try {
        if (banco.salvarMedia(mensagem)) {
          console.log(`[Fog] Média salva: gateway ${mensagem.gatewayId}, talhão ${mensagem.talhaoId}.`);
          void analisarPendentes();
        }
      } catch (erro) {
        console.error('[Fog] Falha ao gravar média:', erro);
      }
    }));
  }
  void analisarPendentes();
  setInterval(() => void analisarPendentes(), 2000);
});
