import { Kafka, logLevel } from 'kafkajs';
import { listaEnderecos } from './config';

export const topico = 'janelas-talhoes';

export function clienteKafka(clientId: string, brokers: string, tentativas: number): Kafka {
  const enderecos = listaEnderecos(brokers, '--kafka').map(({ host, port }) => `${host}:${port}`);
  return new Kafka({
    clientId,
    brokers: enderecos,
    connectionTimeout: 2000,
    requestTimeout: 4000,
    logLevel: logLevel.NOTHING,
    retry: { retries: tentativas },
  });
}

export async function garantirTopico(kafka: Kafka): Promise<void> {
  const admin = kafka.admin();
  try {
    await admin.connect();
    await admin.createTopics({ topics: [{ topic: topico, numPartitions: 1, replicationFactor: 1 }] });
  } finally {
    await admin.disconnect();
  }
}
