import { status, type handleUnaryCall } from '@grpc/grpc-js';
import { parseArgs } from 'node:util';
import { executar, inteiro } from '../compartilhado/config';
import { iniciarRpc, ServicoAtuador, type Atuacao, type ComandoIrrigacao } from '../compartilhado/rpc';

const estados = new Map<string, Atuacao['estado']>();

const definirIrrigacao: handleUnaryCall<ComandoIrrigacao, Atuacao> = ({ request }, responder) => {
  const { gatewayId, talhaoId, estado } = request;
  if (!gatewayId?.trim() || !talhaoId?.trim() || (estado !== 'ligada' && estado !== 'desligada')) {
    responder({ code: status.INVALID_ARGUMENT, message: 'Informe gateway, talhão e estado da irrigação.' });
    return;
  }

  const chave = JSON.stringify([gatewayId, talhaoId]);
  const alterou = (estados.get(chave) ?? 'desligada') !== estado;
  estados.set(chave, estado);
  if (alterou) console.log(`[Atuador] Irrigação ${estado} em ${gatewayId}/${talhaoId}.`);
  responder(null, { estado, alterou });
};

executar(() => {
  const { values } = parseArgs({ options: {
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '5002' },
  } });
  const porta = inteiro(values.port, '--port', 1, 65535);
  iniciarRpc('Atuador simulado', `${values.host}:${porta}`, ServicoAtuador.service, { definirIrrigacao });
});
