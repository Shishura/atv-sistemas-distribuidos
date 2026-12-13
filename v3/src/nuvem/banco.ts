import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { lerEvento, type EventoJanela } from '../compartilhado/eventos';

export function abrirBancoIngestao(caminho: string) {
  mkdirSync(dirname(caminho), { recursive: true });
  const banco = new DatabaseSync(caminho);
  banco.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS eventos (
      evento_id TEXT PRIMARY KEY,
      fim_janela TEXT NOT NULL,
      conteudo TEXT NOT NULL
    );
  `);
  const inserir = banco.prepare(`
    INSERT INTO eventos (evento_id, fim_janela, conteudo)
    VALUES (?, ?, ?) ON CONFLICT (evento_id) DO NOTHING
  `);
  return (evento: EventoJanela) =>
    Number(inserir.run(evento.eventoId, evento.fimJanela, JSON.stringify(evento)).changes) > 0;
}

export function consultarHistorico(caminho: string, limite: number): EventoJanela[] {
  if (!existsSync(caminho)) return [];
  const banco = new DatabaseSync(caminho, { readOnly: true });
  try {
    banco.exec('PRAGMA busy_timeout = 5000');
    if (!banco.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'eventos'").get()) return [];
    const consulta = banco.prepare('SELECT conteudo FROM eventos ORDER BY fim_janela DESC, rowid DESC LIMIT ?');
    return consulta.all(limite).flatMap((linha) => {
      const evento = lerEvento(JSON.parse(String(linha.conteudo)));
      return evento ? [evento] : [];
    });
  } finally {
    banco.close();
  }
}
