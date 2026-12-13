import type { Consumer } from 'kafkajs';
import { resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { executar, obrigatorio } from '../compartilhado/config';
import { lerEvento } from '../compartilhado/eventos';
import { clienteKafka, garantirTopico, topico } from '../compartilhado/kafka';
import { abrirBancoIngestao } from './banco';

executar(() => {
  const { values } = parseArgs({ options: {
    kafka: { type: 'string', default: '127.0.0.1:9092' },
    db: { type: 'string', default: 'data/nuvem.sqlite' },
  } });
  const caminho = resolve(obrigatorio(values.db, '--db'));
  const kafka = clienteKafka('ingestao', values.kafka, 5);
  const gravar = abrirBancoIngestao(caminho);
  console.log(`[Ingestão] Gravando em ${caminho}.`);
  let consumidorAtual: Consumer | undefined;

  async function encerrar(): Promise<void> {
    try {
      await consumidorAtual?.disconnect();
      process.exit(0);
    } catch (erro) {
      console.error('[Ingestão] Falha ao desconectar:', (erro as Error).message);
      process.exit(1);
    }
  }

  process.once('SIGINT', () => void encerrar());
  process.once('SIGTERM', () => void encerrar());

  async function iniciarIngestao(): Promise<void> {
    const consumidor = kafka.consumer({ groupId: 'monitoramento-nuvem' });
    consumidorAtual = consumidor;
    consumidor.on(consumidor.events.CRASH, ({ payload }) => {
      console.error('[Ingestão] Consumo interrompido:', payload.error.message);
      if (!payload.restart) {
        void consumidor.disconnect().catch(() => {}).then(() => {
          setTimeout(() => void iniciarIngestao(), 2000);
        });
      }
    });
    for (;;) {
      try {
        await garantirTopico(kafka);
        await consumidor.connect();
        await consumidor.subscribe({ topic: topico, fromBeginning: true });
        await consumidor.run({
          eachMessage: async ({ message }) => {
            let mensagem: unknown;
            try {
              mensagem = JSON.parse(message.value?.toString() ?? 'null');
            } catch {
              console.error('[Ingestão] Evento com JSON inválido ignorado.');
              return;
            }
            const evento = lerEvento(mensagem);
            if (!evento) {
              console.error('[Ingestão] Evento fora do formato esperado ignorado.');
              return;
            }
            if (gravar(evento)) {
              console.log(`[Ingestão] Evento gravado: ${evento.gatewayId}/${evento.talhaoId}.`);
            }
          },
        });
        console.log(`[Ingestão] Inscrita no tópico ${topico}.`);
        return;
      } catch (erro) {
        console.error('[Ingestão] Kafka indisponível:', (erro as Error).message);
        await consumidor.disconnect().catch(() => {});
        await esperar(2000);
      }
    }
  }

  void iniciarIngestao();
});
