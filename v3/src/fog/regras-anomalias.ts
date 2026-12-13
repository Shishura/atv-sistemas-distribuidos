import type { Alerta, Medias } from '../compartilhado/protocolo';
import type { Atuacao } from '../compartilhado/rpc';

export interface LimitesAnomalias {
  umidadeMinima: number;
  temperaturaMaxima: number;
  chuvaMaxima: number;
}

export function avaliarMedias(
  medicao: Medias,
  limites: LimitesAnomalias,
): { alertas: Alerta[]; estadoIrrigacao: Atuacao['estado'] } {
  const { umidadeMediaPercentual: umidade, temperaturaMediaC: temperatura, chuvaMediaMmPorHora: chuva } = medicao;
  const alertas: Alerta[] = [];
  const umidadeBaixa = umidade < limites.umidadeMinima;

  if (umidadeBaixa) {
    alertas.push({
      codigo: 'UMIDADE_BAIXA',
      mensagem: `Umidade média de ${umidade.toFixed(1)}% abaixo de ${limites.umidadeMinima}%.`,
    });
  }
  if (temperatura > limites.temperaturaMaxima) {
    alertas.push({
      codigo: 'TEMPERATURA_ALTA',
      mensagem: `Temperatura média de ${temperatura.toFixed(1)} °C acima de ${limites.temperaturaMaxima} °C.`,
    });
  }
  if (chuva > limites.chuvaMaxima) {
    alertas.push({
      codigo: 'CHUVA_FORTE',
      mensagem: `Chuva média de ${chuva.toFixed(1)} mm/h acima de ${limites.chuvaMaxima} mm/h.`,
    });
  }

  return { alertas, estadoIrrigacao: umidadeBaixa ? 'ligada' : 'desligada' };
}
