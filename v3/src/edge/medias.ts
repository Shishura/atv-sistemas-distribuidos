import { status, type handleUnaryCall } from '@grpc/grpc-js';
import { parseArgs } from 'node:util';
import { executar, inteiro } from '../compartilhado/config';
import { saoMedidas, type Medias } from '../compartilhado/protocolo';
import { iniciarRpc, ServicoMedias, type Lote } from '../compartilhado/rpc';

const calcular: handleUnaryCall<Lote, Medias> = ({ request }, responder) => {
  const { leituras } = request;
  if (!leituras?.length || !leituras.every(saoMedidas)) {
    responder({ code: status.INVALID_ARGUMENT, message: 'Envie um lote com leituras válidas.' });
    return;
  }

  let somaTemperatura = 0;
  let somaUmidade = 0;
  let somaChuva = 0;
  for (const leitura of leituras) {
    somaTemperatura += leitura.temperaturaC;
    somaUmidade += leitura.umidadePercentual;
    somaChuva += leitura.chuvaMmPorHora;
  }

  const resultado: Medias = {
    temperaturaMediaC: somaTemperatura / leituras.length,
    umidadeMediaPercentual: somaUmidade / leituras.length,
    chuvaMediaMmPorHora: somaChuva / leituras.length,
  };
  console.log(`Médias de ${leituras.length} leituras:`, resultado);
  responder(null, resultado);
};

executar(() => {
  const { values } = parseArgs({ options: {
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '5000' },
  } });
  const porta = inteiro(values.port, '--port', 1, 65535);
  iniciarRpc('Serviço de médias', `${values.host}:${porta}`, ServicoMedias.service, { calcular });
});
