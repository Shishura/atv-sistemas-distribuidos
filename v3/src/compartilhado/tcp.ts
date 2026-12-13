import { createConnection, type Socket } from 'node:net';
import type { Endereco } from './config';

export function conectarTcp(destino: Endereco, papel: string, aoCriar: (socket: Socket) => void): void {
  const rotulo = `${papel} ${destino.host}:${destino.port}`;
  const socket = createConnection(destino);
  socket.on('connect', () => console.log(`Conectado ao ${rotulo}.`));
  socket.on('error', (erro) => console.error(`Erro no ${rotulo}: ${erro.message}`));
  socket.on('close', () => {
    console.log(`Conexão com ${rotulo} encerrada. Nova tentativa em 2 s.`);
    setTimeout(() => conectarTcp(destino, papel, aoCriar), 2000);
  });
  aoCriar(socket);
}
