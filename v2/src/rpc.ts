import * as grpc from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { join } from 'node:path';
import type { Alerta, Medias, Medidas } from './protocolo';

export interface Lote {
  leituras: Medidas[];
}

export interface Medicao {
  umidadeMediaPercentual: number;
}

export interface Analise {
  alerta?: Alerta;
}

type Metodo<P, R> = (pedido: P, opcoes: grpc.CallOptions, resposta: grpc.requestCallback<R>) => grpc.ClientUnaryCall;

type Servico<T> = {
  service: grpc.ServiceDefinition;
  new (destino: string, credenciais: grpc.ChannelCredentials): grpc.Client & T;
};

const definicao = loadSync(join(__dirname, '..', 'proto', 'smart-farm.proto'));
const pacote = grpc.loadPackageDefinition(definicao).smartfarm as unknown as {
  ServicoMedias: Servico<{ calcular: Metodo<Lote, Medias> }>;
  ServicoAnomalias: Servico<{ analisar: Metodo<Medicao, Analise> }>;
};

export const { ServicoMedias, ServicoAnomalias } = pacote;

export function chamar<P, R>(metodo: Metodo<P, R>, pedido: P): Promise<R> {
  return new Promise((resolve, reject) => {
    metodo(pedido, { deadline: Date.now() + 5000 }, (erro, resposta) => {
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
