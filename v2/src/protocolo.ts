import type { Socket } from 'node:net';

export interface Medidas {
  temperaturaC: number;
  umidadePercentual: number;
  chuvaMmPorHora: number;
}

export interface Leitura extends Medidas {
  talhaoId: string;
  timestamp: string;
}

export interface Medias {
  temperaturaMediaC: number;
  umidadeMediaPercentual: number;
  chuvaMediaMmPorHora: number;
}

export interface ResumoJanela extends Medias {
  gatewayId: string;
  talhaoId: string;
  inicioJanela: string;
  fimJanela: string;
  quantidadeLeituras: number;
}

export interface Alerta {
  codigo: string;
  mensagem: string;
}

function objeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null;
}

function texto(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.trim().length > 0;
}

function umidadeValida(valor: unknown): valor is number {
  return typeof valor === 'number' && valor >= 0 && valor <= 100;
}

export function saoMedidas(valor: unknown): valor is Medidas {
  return objeto(valor) && Number.isFinite(valor.temperaturaC) &&
    umidadeValida(valor.umidadePercentual) && Number.isFinite(valor.chuvaMmPorHora);
}

export function ehLeitura(valor: unknown): valor is Leitura {
  return objeto(valor) && texto(valor.talhaoId) && texto(valor.timestamp) && saoMedidas(valor);
}

export function saoMedias(valor: unknown): valor is Medias {
  return objeto(valor) && Number.isFinite(valor.temperaturaMediaC) &&
    umidadeValida(valor.umidadeMediaPercentual) && Number.isFinite(valor.chuvaMediaMmPorHora);
}

export function ehResumo(valor: unknown): valor is ResumoJanela {
  return objeto(valor) && texto(valor.gatewayId) && texto(valor.talhaoId) &&
    texto(valor.inicioJanela) && texto(valor.fimJanela) && saoMedias(valor) &&
    typeof valor.quantidadeLeituras === 'number' &&
    Number.isInteger(valor.quantidadeLeituras) && valor.quantidadeLeituras > 0;
}

export function enviarJson(socket: Socket, mensagem: Leitura | ResumoJanela): void {
  socket.write(`${JSON.stringify(mensagem)}\n`);
}

export function receberJson(socket: Socket, aoReceber: (mensagem: unknown) => void): void {
  let restante = '';
  socket.setEncoding('utf8');
  socket.on('data', (trecho: string) => {
    restante += trecho;
    const linhas = restante.split('\n');
    restante = linhas.pop() ?? '';
    for (const linha of linhas) {
      if (!linha.trim()) continue;
      let mensagem: unknown;
      try {
        mensagem = JSON.parse(linha);
      } catch {
        console.error(`JSON inválido recebido de ${socket.remoteAddress}:${socket.remotePort}`);
        continue;
      }
      aoReceber(mensagem);
    }
  });
}
