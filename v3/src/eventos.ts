import { ehResumo, type Alerta, type ResumoJanela } from './protocolo';
import type { Atuacao } from './rpc';

export interface EventoJanela extends ResumoJanela {
  eventoId: string;
  alerta?: Alerta;
  atuacao?: Atuacao;
}

function registro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null;
}

export function ehEvento(valor: unknown): valor is EventoJanela {
  if (!registro(valor) || !ehResumo(valor) || typeof valor.eventoId !== 'string' || !valor.eventoId) {
    return false;
  }
  const alerta = 'alerta' in valor ? valor.alerta : undefined;
  const atuacao = 'atuacao' in valor ? valor.atuacao : undefined;
  return (alerta === undefined ||
      (registro(alerta) && typeof alerta.codigo === 'string' && typeof alerta.mensagem === 'string')) &&
    (atuacao === undefined ||
      (registro(atuacao) && (atuacao.estado === 'ligada' || atuacao.estado === 'desligada') &&
        typeof atuacao.alterou === 'boolean'));
}
