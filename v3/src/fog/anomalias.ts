import { credentials, status, type handleUnaryCall } from '@grpc/grpc-js';
import { parseArgs } from 'node:util';
import { endereco, executar, inteiro, numero } from '../compartilhado/config';
import { saoMedias } from '../compartilhado/protocolo';
import { chamar, iniciarRpc, ServicoAnomalias, ServicoAtuador, type Analise, type Medicao } from '../compartilhado/rpc';
import { avaliarMedias } from './regras-anomalias';

executar(() => {
  const { values } = parseArgs({ options: {
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '5001' },
    'umidade-minima': { type: 'string', default: '30' },
    'temperatura-maxima': { type: 'string', default: '32' },
    'chuva-maxima': { type: 'string', default: '15' },
    actuator: { type: 'string', default: '127.0.0.1:5002' },
  } });
  const porta = inteiro(values.port, '--port', 1, 65535);
  const limites = {
    umidadeMinima: numero(values['umidade-minima'], '--umidade-minima', 0, 100),
    temperaturaMaxima: numero(values['temperatura-maxima'], '--temperatura-maxima', -100, 100),
    chuvaMaxima: numero(values['chuva-maxima'], '--chuva-maxima', 0, 1000),
  };
  const destino = endereco(values.actuator);
  const atuador = new ServicoAtuador(`${destino.host}:${destino.port}`, credentials.createInsecure());

  const analisar: handleUnaryCall<Medicao, Analise> = async ({ request }, responder) => {
    const { gatewayId, talhaoId } = request;
    if (!gatewayId?.trim() || !talhaoId?.trim() || !saoMedias(request)) {
      responder({ code: status.INVALID_ARGUMENT, message: 'Informe gateway, talhão e as três médias.' });
      return;
    }

    const { alertas, estadoIrrigacao: estado } = avaliarMedias(request, limites);
    const resultado: Analise = { alertas };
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
