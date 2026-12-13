import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { EventoJanela } from '../compartilhado/eventos';
import type { Alerta, ResumoJanela } from '../compartilhado/protocolo';
import type { Analise, Medicao } from '../compartilhado/rpc';

interface MedicaoPendente extends Medicao {
  id: number;
}

interface LinhaJanela {
  id: number;
  gateway_id: string;
  talhao_id: string;
  inicio_janela: string;
  fim_janela: string;
  quantidade_leituras: number;
  temperatura_c: number;
  umidade_percentual: number;
  chuva_mm_por_hora: number;
  analise: string | null;
}

function evento(linha: LinhaJanela): EventoJanela {
  const analise: Partial<Analise> & { alerta?: Alerta } = linha.analise ? JSON.parse(linha.analise) : {};
  return {
    eventoId: JSON.stringify([linha.gateway_id, linha.talhao_id, linha.inicio_janela, linha.fim_janela]),
    gatewayId: linha.gateway_id,
    talhaoId: linha.talhao_id,
    inicioJanela: linha.inicio_janela,
    fimJanela: linha.fim_janela,
    quantidadeLeituras: linha.quantidade_leituras,
    temperaturaMediaC: linha.temperatura_c,
    umidadeMediaPercentual: linha.umidade_percentual,
    chuvaMediaMmPorHora: linha.chuva_mm_por_hora,
    alertas: analise.alertas ?? (analise.alerta ? [analise.alerta] : []),
    atuacao: analise.atuacao,
  };
}

export function abrirBancoFog(caminho: string) {
  mkdirSync(dirname(caminho), { recursive: true });
  const banco = new DatabaseSync(caminho);
  banco.exec(`
    CREATE TABLE IF NOT EXISTS janelas (
      id INTEGER PRIMARY KEY,
      gateway_id TEXT NOT NULL,
      talhao_id TEXT NOT NULL,
      inicio_janela TEXT NOT NULL,
      fim_janela TEXT NOT NULL,
      quantidade_leituras INTEGER NOT NULL,
      temperatura_c REAL NOT NULL,
      umidade_percentual REAL NOT NULL,
      chuva_mm_por_hora REAL NOT NULL,
      analise TEXT,
      publicada INTEGER NOT NULL DEFAULT 0,
      UNIQUE (gateway_id, talhao_id, inicio_janela, fim_janela)
    );
  `);

  const inserir = banco.prepare(`
    INSERT INTO janelas (
      gateway_id, talhao_id, inicio_janela, fim_janela, quantidade_leituras,
      temperatura_c, umidade_percentual, chuva_mm_por_hora
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (gateway_id, talhao_id, inicio_janela, fim_janela) DO NOTHING
  `);
  const paraAnalisar = banco.prepare(`
    SELECT id, gateway_id AS gatewayId, talhao_id AS talhaoId,
           temperatura_c AS temperaturaMediaC, umidade_percentual AS umidadeMediaPercentual,
           chuva_mm_por_hora AS chuvaMediaMmPorHora
    FROM janelas WHERE analise IS NULL ORDER BY id LIMIT 20
  `);
  const salvarAnalise = banco.prepare('UPDATE janelas SET analise = ? WHERE id = ?');
  const paraPublicar = banco.prepare(`
    SELECT * FROM janelas WHERE analise IS NOT NULL AND publicada = 0 ORDER BY id LIMIT 20
  `);
  const marcarPublicada = banco.prepare('UPDATE janelas SET publicada = 1 WHERE id = ?');
  const recentes = banco.prepare('SELECT * FROM janelas WHERE analise IS NOT NULL ORDER BY id DESC LIMIT ?');

  return {
    salvarMedia(media: ResumoJanela): boolean {
      return Number(inserir.run(
        media.gatewayId, media.talhaoId, media.inicioJanela, media.fimJanela, media.quantidadeLeituras,
        media.temperaturaMediaC, media.umidadeMediaPercentual, media.chuvaMediaMmPorHora,
      ).changes) > 0;
    },
    pendentesAnalise(): MedicaoPendente[] {
      return paraAnalisar.all() as unknown as MedicaoPendente[];
    },
    concluirAnalise(id: number, analise: Analise): void {
      salvarAnalise.run(JSON.stringify(analise), id);
    },
    pendentesPublicacao() {
      return (paraPublicar.all() as unknown as LinhaJanela[]).map((linha) => ({
        id: linha.id,
        evento: evento(linha),
      }));
    },
    concluirPublicacao(id: number): void {
      marcarPublicada.run(id);
    },
    recentes(limite: number): EventoJanela[] {
      return (recentes.all(limite) as unknown as LinhaJanela[]).map(evento);
    },
  };
}
