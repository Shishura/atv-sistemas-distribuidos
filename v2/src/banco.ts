import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Alerta, ResumoJanela } from './protocolo';

interface MediaPendente {
  id: number;
  gateway_id: string;
  talhao_id: string;
  umidade_percentual: number;
}

export function abrirBanco(caminho: string) {
  mkdirSync(dirname(caminho), { recursive: true });
  const banco = new DatabaseSync(caminho);
  banco.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS medias (
      id INTEGER PRIMARY KEY,
      gateway_id TEXT NOT NULL,
      talhao_id TEXT NOT NULL,
      inicio_janela TEXT NOT NULL,
      fim_janela TEXT NOT NULL,
      quantidade_leituras INTEGER NOT NULL,
      temperatura_c REAL NOT NULL,
      umidade_percentual REAL NOT NULL,
      chuva_mm_por_hora REAL NOT NULL,
      analisada INTEGER NOT NULL DEFAULT 0,
      UNIQUE (gateway_id, talhao_id, inicio_janela, fim_janela)
    );

    CREATE TABLE IF NOT EXISTS alertas (
      media_id INTEGER PRIMARY KEY REFERENCES medias(id),
      codigo TEXT NOT NULL,
      mensagem TEXT NOT NULL,
      registrado_em TEXT NOT NULL
    );
  `);

  const inserirMedia = banco.prepare(`
    INSERT INTO medias (
      gateway_id, talhao_id, inicio_janela, fim_janela, quantidade_leituras,
      temperatura_c, umidade_percentual, chuva_mm_por_hora
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (gateway_id, talhao_id, inicio_janela, fim_janela) DO NOTHING
  `);
  const consultarPendentes = banco.prepare(`
    SELECT id, gateway_id, talhao_id, umidade_percentual
    FROM medias WHERE analisada = 0 ORDER BY id
  `);
  const inserirAlerta = banco.prepare(`
    INSERT INTO alertas (media_id, codigo, mensagem, registrado_em) VALUES (?, ?, ?, ?)
  `);
  const marcarAnalisada = banco.prepare('UPDATE medias SET analisada = 1 WHERE id = ?');

  return {
    salvarMedia(media: ResumoJanela): boolean {
      const resultado = inserirMedia.run(
        media.gatewayId, media.talhaoId, media.inicioJanela, media.fimJanela, media.quantidadeLeituras,
        media.temperaturaMediaC, media.umidadeMediaPercentual, media.chuvaMediaMmPorHora,
      );
      return Number(resultado.changes) > 0;
    },
    mediasPendentes(): MediaPendente[] {
      return consultarPendentes.all().map((linha) => ({
        id: Number(linha.id),
        gateway_id: String(linha.gateway_id),
        talhao_id: String(linha.talhao_id),
        umidade_percentual: Number(linha.umidade_percentual),
      }));
    },
    concluirAnalise(id: number, alerta?: Alerta): void {
      banco.exec('BEGIN');
      try {
        if (alerta) inserirAlerta.run(id, alerta.codigo, alerta.mensagem, new Date().toISOString());
        marcarAnalisada.run(id);
        banco.exec('COMMIT');
      } catch (erro) {
        banco.exec('ROLLBACK');
        throw erro;
      }
    },
  };
}
