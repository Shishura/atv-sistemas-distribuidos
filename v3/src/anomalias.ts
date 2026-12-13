import { credentials, status, type handleUnaryCall } from '@grpc/grpc-js';
import { parseArgs } from 'node:util';
import { endereco, executar, inteiro, numero } from './config';
import { chamar, iniciarRpc, ServicoAnomalias, ServicoAtuador, type Analise, type Medicao } from './rpc';

executar(() => {
  const { values } = parseArgs({ options: {
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '5001' },
    'umidade-minima': { type: 'string', default: '30' },
    actuator: { type: 'string', default: '127.0.0.1:5002' },
  } });
  const porta = inteiro(values.port, '--port', 1, 65535);
  const limite = numero(values['umidade-minima'], '--umidade-minima', 0, 100);
  const destino = endereco(values.actuator);
  const atuador = new ServicoAtuador(`${destino.host}:${destino.port}`, credentials.createInsecure());

  const analisar: handleUnaryCall<Medicao, Analise> = async ({ request }, responder) => {
    const { gatewayId, talhaoId, umidadeMediaPercentual: umidade } = request;
    if (!gatewayId?.trim() || !talhaoId?.trim() || !Number.isFinite(umidade) || umidade < 0 || umidade > 100) {
      responder({ code: status.INVALID_ARGUMENT, message: 'Medição de umidade inválida.' });
      return;
    }

    const resultado: Analise = {};
    if (umidade < limite) {
      resultado.alerta = {
        codigo: 'UMIDADE_BAIXA',
        mensagem: `Umidade média de ${umidade.toFixed(1)}% abaixo de ${limite}%.`,
      };
    }
    const estado = resultado.alerta ? 'ligada' : 'desligada';
    try {
      const resposta = await chamar(atuador.definirIrrigacao.bind(atuador), { gatewayId, talhaoId, estado }, 1500);
      if (resposta.estado !== estado) throw new Error('Estado solicitado não confirmado.');
      // O proto3 pode omitir booleanos falsos na resposta decodificada.
      resultado.atuacao = { estado, alterou: resposta.alterou === true };
    } catch (erro) {
      console.error(`[Anomalias] Atuador indisponível para ${gatewayId}/${talhaoId}:`, (erro as Error).message);
    }
    responder(null, resultado);
  };

  iniciarRpc('Serviço de anomalias', `${values.host}:${porta}`, ServicoAnomalias.service, { analisar });
});
