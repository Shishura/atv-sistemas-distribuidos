import { createServer, type Socket } from 'node:net';
import { parseArgs } from 'node:util';
import { executar, inteiro, numero, obrigatorio } from './config';
import { enviarJson, type Leitura } from './protocolo';

function aleatorio(minimo: number, maximo: number): number {
  return Math.round((minimo + Math.random() * (maximo - minimo)) * 10) / 10;
}

executar(() => {
  const { values } = parseArgs({ options: {
    id: { type: 'string' },
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '4001' },
    'interval-ms': { type: 'string', default: '10000' },
    'umidade-fixa': { type: 'string' },
  } });
  const talhaoId = obrigatorio(values.id, '--id');
  const porta = inteiro(values.port, '--port', 1, 65535);
  const intervalo = inteiro(values['interval-ms'], '--interval-ms', 100, 2_147_483_647);
  const umidadeFixa = values['umidade-fixa'] === undefined
    ? undefined
    : numero(values['umidade-fixa'], '--umidade-fixa', 0, 100);
  const gateways = new Set<Socket>();

  const servidor = createServer((socket) => {
    const origem = `${socket.remoteAddress}:${socket.remotePort}`;
    gateways.add(socket);
    console.log(`[${talhaoId}] Gateway conectado: ${origem}.`);
    socket.on('close', () => {
      gateways.delete(socket);
      console.log(`[${talhaoId}] Gateway desconectado: ${origem}.`);
    });
    socket.on('error', (erro) => console.error(`[${talhaoId}] ${erro.message}`));
  });

  servidor.on('error', (erro) => {
    console.error(`[${talhaoId}] ${erro.message}`);
    process.exitCode = 1;
  });
  servidor.listen(porta, values.host, () => {
    console.log(`[${talhaoId}] TCP em ${values.host}:${porta}.`);
    setInterval(() => {
      const leitura: Leitura = {
        talhaoId,
        timestamp: new Date().toISOString(),
        temperaturaC: aleatorio(15, 35),
        umidadePercentual: umidadeFixa ?? aleatorio(20, 95),
        chuvaMmPorHora: aleatorio(0, 20),
      };
      console.log(`[${talhaoId}] Leitura:`, leitura);
      for (const gateway of gateways) enviarJson(gateway, leitura);
    }, intervalo);
  });
});
