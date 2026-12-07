# Smart Farm v2

Os talhões simulam temperatura (°C), umidade (%) e chuva (mm/h). Cada gateway coleta os dados de seus talhões pela rede local. Ao fechar uma janela de tempo, ele pede as três médias de cada talhão ao serviço de médias por gRPC. A Fog recebe os resultados dos gateways, grava em SQLite e chama o serviço de anomalias por gRPC.

## Arquitetura

Cada seta TCP ou gRPC mostra quem abre a conexão. Os talhões enviam leituras aos gateways e os gateways enviam médias à Fog pelas conexões TCP já abertas. Os dois grupos Edge e seus três talhões ilustram a topologia da figura. Cada grupo pode ter sua própria quantidade de talhões e a Fog pode receber dados de mais gateways.

```mermaid
flowchart LR
    subgraph E1[Edge 1]
        G1[Gateway 1] -->|TCP| T11[Talhão 1]
        G1 -->|TCP| T12[Talhão 2]
        G1 -->|TCP| T13[Talhão 3]
    end
    subgraph E2[Edge 2]
        G2[Gateway 2] -->|TCP| T21[Talhão 4]
        G2 -->|TCP| T22[Talhão 5]
        G2 -->|TCP| T23[Talhão 6]
    end
    subgraph EDGE[Serviço compartilhado na Edge]
        M[Serviço de médias]
    end
    subgraph FOG[FOG · servidor local]
        F[Fog]
        A[Serviço de anomalias]
        DB[(SQLite · médias e alertas)]
        F -->|gRPC| A
        F -->|Grava| DB
    end
    G1 -->|gRPC| M
    G2 -->|gRPC| M
    F -->|TCP| G1
    F -->|TCP| G2
```

Cada instância de talhão simula as três medidas. Os gateways usam a mesma implementação em `src/gateway.ts`. As interfaces gRPC estão em `proto/smart-farm.proto`.

## Demonstração em um computador

Com **Node.js 24 ou superior**, prepare o projeto dentro de `v2/`.

```bash
npm install
npm run build
```

Execute cada linha em um terminal separado, sempre dentro de `v2/`. O exemplo usa um talhão seco e dois com umidade normal.

```bash
npm run medias -- --host 127.0.0.1
npm run anomalias -- --host 127.0.0.1 --umidade-minima 30
npm run fog -- --gateways 127.0.0.1:6001,127.0.0.1:6002
npm run gateway -- --id G1 --host 127.0.0.1 --port 6001 --plots 127.0.0.1:4001,127.0.0.1:4002 --window-ms 10000
npm run gateway -- --id G2 --host 127.0.0.1 --port 6002 --plots 127.0.0.1:4003 --window-ms 10000
npm run talhao -- --id T1 --host 127.0.0.1 --port 4001 --interval-ms 2000 --umidade-fixa 25
npm run talhao -- --id T2 --host 127.0.0.1 --port 4002 --interval-ms 2000 --umidade-fixa 65
npm run talhao -- --id T3 --host 127.0.0.1 --port 4003 --interval-ms 2000 --umidade-fixa 60
```

A Fog recebe uma média por talhão em cada janela com leituras. Com esse exemplo, só `T1` gera **“Irrigação simulada no talhão T1 (gateway G1)”**. Cada nova janela abaixo do limite gera um alerta. O limite padrão é 30%. Fora da demonstração, `--umidade-fixa` pode ser omitido para simular variação na umidade. Os padrões são 10 segundos entre leituras e 60 segundos por janela.

Para executar na rede local, os servidores escutam em `0.0.0.0` por padrão. Nas listas `--plots` e `--gateways`, use o IP real de cada máquina. Use `--average IP:porta` no gateway e `--anomaly IP:porta` na Fog se os serviços gRPC estiverem em outro computador. A rede precisa permitir conexões entre as máquinas nas portas configuradas.

## Histórico no SQLite

A Fog cria `data/smart-farm.sqlite` ao iniciar. Use `--db` para escolher outro caminho. O banco guarda uma linha com as três médias de cada talhão por janela e liga cada alerta à média que o gerou. As leituras brutas ficam em memória durante a coleta e o cálculo.

Para consultar os últimos registros pelo terminal, execute dentro de `v2/` após a Fog receber dados.

```bash
node -e 'const {DatabaseSync} = require("node:sqlite"); const db = new DatabaseSync("data/smart-farm.sqlite", {readOnly:true}); console.table(db.prepare("SELECT m.gateway_id, m.talhao_id, m.fim_janela, m.quantidade_leituras, m.temperatura_c, m.umidade_percentual, m.chuva_mm_por_hora, a.codigo AS alerta FROM medias m LEFT JOIN alertas a ON a.media_id = m.id ORDER BY m.id DESC LIMIT 10").all()); db.close()'
```

Ao reiniciar a Fog com o mesmo arquivo, os registros já gravados continuam disponíveis. Se o serviço de anomalias estiver indisponível, a média fica no banco pendente de análise. O gateway entrega as novas médias às conexões ativas da Fog. Médias geradas enquanto a Fog estiver desconectada não são reenviadas.
