export interface Endereco {
  host: string;
  port: number;
}

export function obrigatorio(valor: string | undefined, opcao: string): string {
  if (!valor?.trim()) throw new Error(`Informe ${opcao}.`);
  return valor.trim();
}

export function numero(valor: string, opcao: string, minimo: number, maximo: number): number {
  const resultado = Number(valor);
  if (!valor.trim() || !Number.isFinite(resultado) || resultado < minimo || resultado > maximo) {
    throw new Error(`${opcao} deve ser um número entre ${minimo} e ${maximo}.`);
  }
  return resultado;
}

export function inteiro(valor: string, opcao: string, minimo: number, maximo: number): number {
  const resultado = numero(valor, opcao, minimo, maximo);
  if (!Number.isInteger(resultado)) throw new Error(`${opcao} deve ser um número inteiro.`);
  return resultado;
}

export function endereco(valor: string): Endereco {
  const partes = valor.trim().split(':');
  const [host, porta] = partes;
  if (partes.length !== 2 || !host || !porta) {
    throw new Error(`Endereço inválido: ${valor}. Use IP:porta ou nome:porta.`);
  }
  return { host, port: inteiro(porta, 'porta', 1, 65535) };
}

export function listaEnderecos(valor: string | undefined, opcao: string): Endereco[] {
  const lista = obrigatorio(valor, opcao).split(',').map((item) => item.trim());
  return [...new Set(lista)].map(endereco);
}

export function executar(iniciar: () => void): void {
  try {
    iniciar();
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  }
}
