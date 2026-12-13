import { ehResumo, type Alerta, type ResumoJanela } from './protocolo';
import type { Atuacao } from './rpc';

export interface EventoJanela extends ResumoJanela {
  eventoId: string;
  alertas: Alerta[];
  atuacao?: Atuacao;
}

type EventoRecebido = Omit<EventoJanela, 'alertas'> & { alertas?: Alerta[]; alerta?: Alerta };

function registro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null;
}

function ehAlerta(valor: unknown): valor is Alerta {
  return registro(valor) && typeof valor.codigo === 'string' && typeof valor.mensagem === 'string';
}

function ehEvento(valor: unknown): valor is EventoRecebido {
  if (!registro(valor) || !ehResumo(valor) || typeof valor.eventoId !== 'string' || !valor.eventoId) {
    return false;
  }
  const alerta = 'alerta' in valor ? valor.alerta : undefined;
  const alertas = 'alertas' in valor ? valor.alertas : undefined;
  const atuacao = 'atuacao' in valor ? valor.atuacao : undefined;
  return (alerta === undefined || ehAlerta(alerta)) &&
    (alertas === undefined || (Array.isArray(alertas) && alertas.every(ehAlerta))) &&
    (atuacao === undefined ||
      (registro(atuacao) && (atuacao.estado === 'ligada' || atuacao.estado === 'desligada') &&
        typeof atuacao.alterou === 'boolean'));
}

export function lerEvento(valor: unknown): EventoJanela | undefined {
  if (!ehEvento(valor)) return undefined;
  const { alerta, alertas, ...evento } = valor;
  return { ...evento, alertas: alertas ?? (alerta ? [alerta] : []) };
}
