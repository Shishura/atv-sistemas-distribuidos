import { status, type handleUnaryCall } from '@grpc/grpc-js';
import { parseArgs } from 'node:util';
import { executar, inteiro, numero } from './config';
import { iniciarRpc, ServicoAnomalias, type Analise, type Medicao } from './rpc';

executar(() => {
  const { values } = parseArgs({ options: {
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '5001' },
    'umidade-minima': { type: 'string', default: '30' },
  } });
  const porta = inteiro(values.port, '--port', 1, 65535);
  const limite = numero(values['umidade-minima'], '--umidade-minima', 0, 100);

  const analisar: handleUnaryCall<Medicao, Analise> = ({ request }, responder) => {
    const umidade = request.umidadeMediaPercentual;
    if (!Number.isFinite(umidade) || umidade < 0 || umidade > 100) {
      responder({ code: status.INVALID_ARGUMENT, message: 'Umidade fora da faixa de 0% a 100%.' });
      return;
    }
    if (umidade < limite) {
      responder(null, { alerta: {
        codigo: 'UMIDADE_BAIXA',
        mensagem: `Umidade média de ${umidade.toFixed(1)}% abaixo do limite de ${limite}%.`,
      } });
      return;
    }
    responder(null, {});
  };

  iniciarRpc('Serviço de anomalias', `${values.host}:${porta}`, ServicoAnomalias.service, { analisar });
});
