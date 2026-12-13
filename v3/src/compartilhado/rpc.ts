import * as grpc from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { join } from 'node:path';
import type { Alerta, Medias, Medidas } from './protocolo';

export interface Lote {
  leituras: Medidas[];
}

export interface Medicao extends Medias {
  gatewayId: string;
  talhaoId: string;
}

export interface Atuacao {
  estado: 'ligada' | 'desligada';
  alterou: boolean;
}

export interface ComandoIrrigacao {
  gatewayId: string;
  talhaoId: string;
  estado: Atuacao['estado'];
}

export interface Analise {
  alertas: Alerta[];
  atuacao?: Atuacao;
}

type Metodo<P, R> = (pedido: P, opcoes: grpc.CallOptions, resposta: grpc.requestCallback<R>) => grpc.ClientUnaryCall;

type Servico<T> = {
  service: grpc.ServiceDefinition;
  new (destino: string, credenciais: grpc.ChannelCredentials): grpc.Client & T;
};

const definicao = loadSync(join(__dirname, '..', '..', 'proto', 'smart-farm.proto'), { arrays: true });
const pacote = grpc.loadPackageDefinition(definicao).smartfarm as unknown as {
  ServicoMedias: Servico<{ calcular: Metodo<Lote, Medias> }>;
  ServicoAnomalias: Servico<{ analisar: Metodo<Medicao, Analise> }>;
  ServicoAtuador: Servico<{ definirIrrigacao: Metodo<ComandoIrrigacao, Atuacao> }>;
};

export const { ServicoMedias, ServicoAnomalias, ServicoAtuador } = pacote;

export function chamar<P, R>(metodo: Metodo<P, R>, pedido: P, prazoMs = 5000): Promise<R> {
  return new Promise((resolve, reject) => {
    metodo(pedido, { deadline: Date.now() + prazoMs }, (erro, resposta) => {
      if (erro) reject(erro);
      else if (resposta === undefined) reject(new Error('O serviço não retornou uma resposta.'));
      else resolve(resposta);
    });
  });
}

export function iniciarRpc(
  nome: string,
  endereco: string,
  servico: grpc.ServiceDefinition,
  metodos: grpc.UntypedServiceImplementation,
): void {
  const servidor = new grpc.Server();
  servidor.addService(servico, metodos);
  servidor.bindAsync(endereco, grpc.ServerCredentials.createInsecure(), (erro) => {
    if (erro) {
      console.error(`${nome}: ${erro.message}`);
      process.exitCode = 1;
      return;
    }
    console.log(`${nome} escutando em ${endereco} via gRPC.`);
  });
}
