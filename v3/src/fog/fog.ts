import { credentials } from '@grpc/grpc-js';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { abrirBancoFog } from './banco';
import { endereco, executar, inteiro, listaEnderecos, obrigatorio } from '../compartilhado/config';
import { servirHistorico } from '../compartilhado/http';
import { clienteKafka, garantirTopico, topico } from '../compartilhado/kafka';
import { ehResumo, receberJson } from '../compartilhado/protocolo';
import { chamar, ServicoAnomalias } from '../compartilhado/rpc';
import { conectarTcp } from '../compartilhado/tcp';

executar(() => {
  const { values } = parseArgs({ options: {
    gateways: { type: 'string' },
    anomaly: { type: 'string', default: '127.0.0.1:5001' },
    kafka: { type: 'string', default: '127.0.0.1:9092' },
    db: { type: 'string', default: 'data/fog.sqlite' },
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '7000' },
  } });
  const gateways = listaEnderecos(values.gateways, '--gateways');
  const destino = endereco(values.anomaly);
  const porta = inteiro(values.port, '--port', 1, 65535);
  const caminho = resolve(obrigatorio(values.db, '--db'));
  const banco = abrirBancoFog(caminho);
  const anomalias = new ServicoAnomalias(`${destino.host}:${destino.port}`, credentials.createInsecure());
  const kafka = clienteKafka('fog', values.kafka, 0);
  const produtor = kafka.producer({ allowAutoTopicCreation: false });
  let analisando = false;
  let publicando = false;
  let produtorPronto = false;

  async function analisarPendentes(): Promise<void> {
    if (analisando) return;
    analisando = true;
    try {
      for (const { id, ...medicao } of banco.pendentesAnalise()) {
        const resultado = await chamar(anomalias.analisar.bind(anomalias), medicao);
        if (resultado.atuacao) {
          resultado.atuacao.alterou = resultado.atuacao.alterou === true;
        }
        banco.concluirAnalise(id, resultado);
        for (const alerta of resultado.alertas) {
          console.log(`[Fog] ${medicao.gatewayId}/${medicao.talhaoId} ${alerta.codigo}: ${alerta.mensagem}`);
        }
      }
    } catch (erro) {
      console.error('[Fog] Análise pendente:', (erro as Error).message);
    } finally {
      analisando = false;
    }
  }

  async function publicarPendentes(): Promise<void> {
    if (publicando) return;
    publicando = true;
    try {
      const pendentes = banco.pendentesPublicacao();
      if (pendentes.length === 0) return;
      if (!produtorPronto) {
        await garantirTopico(kafka);
        await produtor.connect();
        produtorPronto = true;
      }
      await produtor.send({
        topic: topico,
        messages: pendentes.map(({ evento }) => ({
          key: evento.eventoId, value: JSON.stringify(evento),
        })),
      });
      for (const { id } of pendentes) banco.concluirPublicacao(id);
      console.log(`[Fog] ${pendentes.length} janela(s) enviada(s) ao Kafka.`);
    } catch (erro) {
      console.error('[Fog] Publicação pendente:', (erro as Error).message);
      produtorPronto = false;
      await produtor.disconnect().catch(() => {});
    } finally {
      publicando = false;
    }
  }

  servirHistorico(values.host, porta, 'fog', banco.recentes);
  console.log(`[Fog] Histórico em ${caminho}.`);
  for (const gateway of gateways) {
    conectarTcp(gateway, 'gateway', (socket) => receberJson(socket, (mensagem) => {
      if (!ehResumo(mensagem)) {
        console.error(`[Fog] Resumo de ${gateway.host}:${gateway.port} inválido.`);
        return;
      }
      try {
        if (banco.salvarMedia(mensagem)) {
          console.log(`[Fog] Média salva: ${mensagem.gatewayId}/${mensagem.talhaoId}.`);
          void analisarPendentes();
        }
      } catch (erro) {
        console.error('[Fog] Falha ao gravar média:', (erro as Error).message);
      }
    }));
  }
  void analisarPendentes();
  setInterval(() => void analisarPendentes(), 2000);
  void publicarPendentes();
  setInterval(() => void publicarPendentes(), 2000);
});
