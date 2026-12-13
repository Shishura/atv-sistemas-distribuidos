import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { executar, inteiro, obrigatorio } from '../compartilhado/config';
import { servirHistorico } from '../compartilhado/http';
import { consultarHistorico } from './banco';

executar(() => {
  const { values } = parseArgs({ options: {
    db: { type: 'string', default: 'data/nuvem.sqlite' },
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: '8080' },
  } });
  const porta = inteiro(values.port, '--port', 1, 65535);
  const caminho = resolve(obrigatorio(values.db, '--db'));
  servirHistorico(values.host, porta, 'nuvem', (limite) => consultarHistorico(caminho, limite));
  console.log(`[API] Histórico em ${caminho}.`);
});
