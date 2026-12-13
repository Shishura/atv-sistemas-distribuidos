import { createServer, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EventoJanela } from './eventos';

type Consultar = (limite: number) => EventoJanela[];

function json(resposta: ServerResponse, status: number, dados: unknown): void {
  resposta.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  resposta.end(JSON.stringify(dados));
}

function paginas(origem: 'fog' | 'nuvem'): Map<string, { tipo: string; conteudo: Buffer }> {
  const pasta = join(__dirname, '..', '..', 'public');
  const dashboard = readFileSync(join(pasta, 'index.html'), 'utf8');
  const pagina = (modo: string) => Buffer.from(dashboard.replace('%ORIGEM%', origem).replace('%MODO%', modo));
  return new Map([
    ['/', { tipo: 'text/html; charset=utf-8', conteudo: pagina('painel') }],
    ['/mobile', { tipo: 'text/html; charset=utf-8', conteudo: pagina('mobile') }],
    ['/painel.js', { tipo: 'text/javascript; charset=utf-8', conteudo: readFileSync(join(pasta, 'painel.js')) }],
    ['/painel.css', { tipo: 'text/css; charset=utf-8', conteudo: readFileSync(join(pasta, 'painel.css')) }],
  ]);
}

export function servirHistorico(host: string, porta: number, origem: 'fog' | 'nuvem', consultar: Consultar): void {
  const estaticos = paginas(origem);
  const servidor = createServer((pedido, resposta) => {
    const url = new URL(pedido.url ?? '/', 'http://localhost');
    if (pedido.method !== 'GET') {
      resposta.setHeader('Allow', 'GET');
      json(resposta, 405, { erro: 'Use GET.' });
      return;
    }

    if (url.pathname === '/api/eventos') {
      const limite = Number(url.searchParams.get('limite') ?? '30');
      if (!Number.isInteger(limite) || limite < 1 || limite > 200) {
        json(resposta, 400, { erro: 'O limite deve ser um inteiro de 1 a 200.' });
        return;
      }
      try {
        json(resposta, 200, consultar(limite));
      } catch (erro) {
        console.error('[HTTP] Não foi possível consultar o histórico:', (erro as Error).message);
        json(resposta, 500, { erro: 'Falha ao consultar o histórico.' });
      }
      return;
    }
    const arquivo = estaticos.get(url.pathname);
    if (!arquivo) {
      json(resposta, 404, { erro: 'Rota não encontrada.' });
      return;
    }
    resposta.writeHead(200, { 'Content-Type': arquivo.tipo, 'Cache-Control': 'no-cache' });
    resposta.end(arquivo.conteudo);
  });
  servidor.on('error', (erro) => {
    console.error(`[HTTP ${origem}] ${erro.message}`);
    process.exit(1);
  });
  servidor.listen(porta, host, () => console.log(`[HTTP ${origem}] Escutando em ${host}:${porta}.`));
}
