import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as esperar } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { executar, inteiro, obrigatorio } from './config';
import { ehEvento, type EventoJanela } from './eventos';
import { servirHistorico } from './http';
import { clienteKafka, garantirTopico, topico } from './kafka';

executar(() => {
  const { values } = parseArgs({ options: {
    kafka: { type: 'string', default: '127.0.0.1:9092' },
    db: { type: 'string', default: 'data/nuvem.sqlite' },
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '8080' },
  } });
  const porta = inteiro(values.port, '--port', 1, 65535);
  const caminho = resolve(obrigatorio(values.db, '--db'));
  const kafka = clienteKafka('nuvem', values.kafka, 5);
  mkdirSync(dirname(caminho), { recursive: true });
  const banco = new DatabaseSync(caminho);
  banco.exec(`
    CREATE TABLE IF NOT EXISTS eventos (
      evento_id TEXT PRIMARY KEY,
      fim_janela TEXT NOT NULL,
      conteudo TEXT NOT NULL
    );
  `);
  const inserir = banco.prepare('INSERT INTO eventos VALUES (?, ?, ?) ON CONFLICT (evento_id) DO NOTHING');
  const recentes = banco.prepare('SELECT conteudo FROM eventos ORDER BY fim_janela DESC, rowid DESC LIMIT ?');
  servirHistorico(values.host, porta, 'nuvem', (limite) =>
    recentes.all(limite).map((linha) => JSON.parse(String(linha.conteudo)) as EventoJanela));
  console.log(`[Nuvem] Histórico em ${caminho}.`);

  async function iniciarIngestao(): Promise<void> {
    const consumidor = kafka.consumer({ groupId: 'monitoramento-nuvem' });
    consumidor.on(consumidor.events.CRASH, ({ payload }) => {
      console.error('[Nuvem] Consumo interrompido:', payload.error.message);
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
            let evento: unknown;
            try {
              evento = JSON.parse(message.value?.toString() ?? 'null');
            } catch {
              console.error('[Nuvem] Evento com JSON inválido ignorado.');
              return;
            }
            if (!ehEvento(evento)) {
              console.error('[Nuvem] Evento fora do formato esperado ignorado.');
              return;
            }
            const resultado = inserir.run(evento.eventoId, evento.fimJanela, JSON.stringify(evento));
            if (Number(resultado.changes) > 0) {
              console.log(`[Nuvem] Evento gravado: ${evento.gatewayId}/${evento.talhaoId}.`);
            }
          },
        });
        console.log(`[Nuvem] Inscrita no tópico ${topico}.`);
        return;
      } catch (erro) {
        console.error('[Nuvem] Kafka indisponível:', (erro as Error).message);
        await consumidor.disconnect().catch(() => {});
        await esperar(2000);
      }
    }
  }

  void iniciarIngestao();
});
