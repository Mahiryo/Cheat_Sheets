# Console de controle GrowthBook + triagem Java IBM / HR

Duas partes, interface em modo escuro:

- **Console de controle** (Node 22 + Express): cria, edita, liga/desliga, arquiva e exclui
  feature flags; edita as **regras** (forçar valor, rollout %, experimento), com ordem,
  condição e ambientes; cria, edita, inicia, para e arquiva **experimentos**, com **pesos
  por variação e cobertura**. Flags inteiras (valor, regras, condições, ambientes) também podem
  ser escritas e aplicadas como **JSON**. Tudo pela REST API do GrowthBook (secret key).
- **Triagem Java 21**: recebe o **cliente como JSON** (todos os campos viram atributos do SDK),
  avalia a flag localmente com o SDK Java oficial, encaminha para IBM ou HR e grava **cada decisão
  numa coleção MongoDB**. Os clientes podem vir do simulador ou de uma **coleção MongoDB de clientes**.
  Fica operando com o último snapshot se o GrowthBook cair, e não espera o MongoDB.

```text
             Console (8080) ── REST API (secret key) ──▶ GrowthBook ──▶ publica payload do SDK
                  │                                                         │
                  │ /api/triagem/*                         polling (GB_FEATURES_URL)
                  ▼                                                         ▼
  clientes ─▶ TriagemServer (8093) ◀──── FeatureCache (RAM + snapshot em disco)
  (JSON)         │          │      │
              IBM 8094   HR 8095   └──▶ MongoSink (fila em memória) ──▶ MongoDB  triagem.decisoes
                                                                           triagem.clientes ──▶ /colecao/processar
```

## 1. Pré-requisitos

- Node 22+ e npm; Java 21 e Maven 3.9+.
- Uma conta no GrowthBook Cloud com uma **secret key** da API (Settings → API Keys) e uma
  **SDK connection** com payload em texto claro, sem criptografia (SDK Configuration → SDK Connections).
  API: `https://api.growthbook.io`; SDKs: `https://cdn.growthbook.io`.
- Acesso ao npm, Maven Central e JitPack no primeiro build.

Na raiz:

```sh
npm ci
npm run sdk:java:build      # gera sdk-sidecars/java/target/growthbook-sdk-sidecar.jar
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
```

No `.env`, `GB_API_HOST` e `GB_SDK_HOST` já apontam para o GrowthBook Cloud. Se quiser conectar sem digitar,
preencha `GB_SECRET_KEY`.

**TLS:** por padrão nada valida a cadeia de certificados nem o hostname: console (API, SDK e chamadas ao Java),
triagem Java (polling do GrowthBook e chamadas aos fornecedores) e a coleção Postman (`strictSSL=false`).
A conexão continua criptografada quando a URL é `https`. Para validar a cadeia, defina `GB_TLS_VERIFY=true`
no `.env` do console **e** no ambiente do processo Java. O MySQL já vem com `MYSQL_SSL=disabled`;
`insecure` usa TLS sem validar a cadeia e `verify` valida.

## 2. Rodar (três terminais na raiz)

```sh
npm run fornecedores        # IBM 8094 e HR 8095 simulados
```

```sh
# Linux
export GB_FEATURES_URL='https://cdn.growthbook.io/api/features/SEU_CLIENT_KEY'
export MONGO_URI='mongodb://localhost:27017'          # ou mongodb+srv://usuario:senha@cluster/...
npm run triagem
# PowerShell
$env:GB_FEATURES_URL = 'https://cdn.growthbook.io/api/features/SEU_CLIENT_KEY'
$env:MONGO_URI = 'mongodb://localhost:27017'
npm run triagem
```

```sh
npm start                   # http://127.0.0.1:8080
```

`GB_FEATURES_URL` é a URL completa da SDK connection (`https://cdn.growthbook.io/api/features/` + client key `sdk-...`),
não a da API administrativa.
Sem ela, a triagem não sincroniza e usa o snapshot local, ou IBM 100%.
Sem `MONGO_URI`, a triagem roteia normalmente, mas não grava decisões e as rotas de coleção respondem 400.

## 3. Usar o console

Abra http://127.0.0.1:8080 e conecte com a secret key.

### Aba Flags

| Ação | Como |
|---|---|
| Criar | Formulário "Nova feature flag". Nasce **desligada** em todos os ambientes; pode já vir com uma regra de forçar valor ou rollout %. |
| Ligar/desligar | Checkbox do ambiente na tabela. |
| Editar dados | **Editar** → descrição, owner, tags, valor padrão → *Salvar dados*. |
| Editar regras | **Editar** → adicionar, alterar, ativar/desativar, mover (↑ ↓) ou remover regras → *Salvar regras*. |
| Arquivar / excluir | *Arquivar* desliga em todos os ambientes; com "Mostrar arquivadas", *Excluir* pede a chave. |

Tipos de regra no editor:

- **forçar valor**: todos que casarem com a condição recebem o valor.
- **rollout %**: o valor vai para X% dos usuários, escolhidos pelo *hash attribute* (`id` por padrão).
- **experimento**: liga a flag a um experimento; o editor pede o valor da flag em cada variação.
  Pesos e cobertura ficam no experimento.

Cada regra aceita uma condição JSON opcional (ex.: `{"vip": true}`) e pode valer em todos os
ambientes ou só nos marcados. A primeira regra que casar, de cima para baixo, define o valor.
Tipos criados só pelo painel do GrowthBook (ex.: *safe rollout*) aparecem como somente leitura
e são preservados.

*Salvar regras* envia a lista completa: a API v2 **substitui todas as regras** da flag e
publica na hora. Se a flag foi alterada por outra pessoa desde que o editor abriu, o console
recusa (409) e pede para reabrir.

### Flag como JSON (topo da aba Flags)

Escreva a flag inteira e clique em *Aplicar no GrowthBook*: o console cria a flag se não existir, ou
altera só o que mudou (dados, regras, ligar/desligar por ambiente). Antes de aplicar ele sempre mostra
a pré-visualização: a lista de mudanças e as chamadas exatas à API. Também dá para carregar uma flag
existente (*JSON* na tabela ou *Abrir como JSON* no editor), mudar e aplicar de volta. Há modelos prontos:
roteamento IBM/HR, kill switch, configuração JSON por segmento e flag ligada a experimento.

```json
{
  "id": "config-atendimento",
  "valueType": "json",
  "defaultValue": { "timeoutMs": 3000, "fila": "padrao" },
  "owner": "voce@empresa.com",
  "environments": { "production": true, "dev": false },
  "rules": [
    { "type": "force", "value": { "timeoutMs": 5000, "fila": "atacado" }, "condition": { "segmento": "atacado" } },
    { "type": "rollout", "value": { "timeoutMs": 2000, "fila": "padrao" }, "percent": 25, "hashAttribute": "id" },
    { "type": "experiment", "experiment": "ibm-hr", "values": { "IBM": "...", "HR": "..." } }
  ]
}
```

- Valores em JSON nativo (`true`, `"IBM"`, `10`, `{...}`); o console converte para o formato de texto da API.
- `condition` é um objeto (sintaxe do GrowthBook, estilo MongoDB): `{"idade": {"$gte": 60}, "pais": {"$in": ["BR","AR"]}}`.
- `percent` de 0 a 100; experimento pela tracking key ou id, valores por nome da variação.
- `environments` numa regra limita a regra a esses ambientes; omitir vale para todos.
- Omitir `rules` mantém as regras atuais. `{"type": "raw", "rule": {...}}` passa uma regra no formato da API.
- O tipo (`valueType`) de uma flag existente não pode mudar; flag arquivada não é alterada.

No editor de regras, valores de flags JSON têm editor com validação, e cada regra tem um **construtor de
condição** (atributo, operador, valor), com opção de editar como JSON para condições avançadas (`$or`...).

### Aba Experimentos

| Ação | Como |
|---|---|
| Criar | Nome, tracking key, owner, hash attribute, variações com **valor da flag e peso %**, cobertura %. Opcional: vincular a uma flag, no topo ou no fim das regras. |
| Editar dados | **Editar** → nome, owner, hash attribute, tags, hipótese. |
| Alterar pesos/cobertura | **Editar** → "Tráfego (fase atual)" → pesos (somam 100%) e cobertura. |
| Iniciar / parar | *Iniciar* no rascunho; *Parar* com resultado, vencedora e opção de liberar a vencedora. |
| Arquivar | Rascunho ou parado. |

Data source e assignment query são **opcionais**: sem eles o SDK divide o tráfego normalmente,
mas o GrowthBook não analisa métricas.

Com o experimento rodando, mudar pesos, cobertura ou hash attribute reatribui parte dos usuários,
porque não há sticky bucketing.

### Aprovações

Se o GrowthBook exigir aprovação, a API responde 202 e o console avisa que a alteração ficou
**retida para aprovação**. Ela só vale depois de aprovada no painel.

### Outras abas

- **Simulação**: avalia usuários no SDK JavaScript embutido e, se `SDK_JAVA_URL` estiver
  definido (`npm run sdk:java`), também no SDK Java.
- **Log da API**: cada chamada feita ao GrowthBook na sessão.
- **Métodos**: o mapa rota do console → endpoint do GrowthBook.
- **Dados (MySQL)**: só com `DB_ENABLED=true`.

## 4. Simulador de triagem (http://127.0.0.1:8080/triagem.html)

O cliente é sempre um JSON com `cliente_id` obrigatório; os outros campos são livres e viram atributos
do SDK (usados nas condições das regras) e são repassados inteiros ao fornecedor.

1. **Origem dos clientes**
   - *Gerar no simulador*: um modelo diz como gerar cada campo. Por exemplo, `"cli-{seq}"` gera um id sequencial,
     `["BR","AR"]` sorteia um item, `{"$pesos": {"ouro": 10, "prata": 90}}` sorteia com pesos,
     `{"$min": 18, "$max": 80}` gera um número no intervalo e `{"$chance": 10}` dá true em 10% dos clientes.
   - *Carregar da coleção MongoDB*: lê até 200 clientes com um filtro MongoDB (ex.: `{"segmento": "atacado"}`).
   - *Colar / editar JSON*: edite a lista à mão.
2. **Clientes (JSON)**: *Encaminhar à triagem* (lotes de 500) ou *Salvar na coleção MongoDB*.
3. **Processar a coleção**: a triagem lê os clientes direto do MongoDB (mesmo filtro, até 5000) e encaminha.
4. **Cliente único**: encaminha um JSON e mostra a decisão completa.

O resultado mostra a divisão IBM/HR, falhas, a configuração usada e uma amostra com a origem do valor
(`force`, `experiment`, `defaultValue`), a regra e o experimento/variação.

## 5. MongoDB

| Coleção | Conteúdo |
|---|---|
| `triagem.decisoes` | Um documento por cliente encaminhado: `ts`, `cliente_id`, `cliente` (JSON completo), `flag`, `valorFlag`, `origemValor`, `regra`, `experimento`, `variacao`, `fornecedor`, `aceito`, `httpStatus`, `latenciaFornecedorMs`, `configuracao`, `fonte` (`api`, `simulador`, `colecao`), `lote` |
| `triagem.clientes` | Clientes JSON a processar (gravados pelo simulador ou por você) |

- A gravação é assíncrona: as decisões entram numa fila em memória (`MONGO_FILA`, padrão 20000) e são gravadas
  em lotes de até 500. Se o MongoDB cair, a triagem continua roteando; o lote pendente é retentado a cada 2 s
  e, com a fila cheia, novas decisões são descartadas (contadas em `/health`). Ao encerrar, a fila é gravada.
- Índices criados na partida: `decisoes.ts` (desc), `decisoes.cliente_id`, `clientes.cliente_id`.
- Variáveis: `MONGO_URI`, `MONGO_DB` (`triagem`), `MONGO_DECISOES` (`decisoes`), `MONGO_CLIENTES` (`clientes`), `MONGO_FILA`.
- Com `GB_TLS_VERIFY` diferente de `true`, a conexão TLS com o MongoDB também não valida certificado nem hostname.
- Consultas úteis no `mongosh`:

```js
db.decisoes.aggregate([{ $group: { _id: "$fornecedor", n: { $sum: 1 } } }])
db.decisoes.find({ "cliente.segmento": "atacado" }).sort({ ts: -1 }).limit(10)
db.decisoes.aggregate([{ $group: { _id: { exp: "$experimento", v: "$variacao" }, n: { $sum: 1 } } }])
```

## 6. Exemplo IBM / HR

1. Flags → criar `fornecedor-triagem`, tipo **string**, padrão `IBM`, regra rollout `HR` 10% → ligar em `production`.
2. Abrir http://127.0.0.1:8080/triagem.html, gerar 500 clientes e encaminhar: ~10% HR.
3. Editar → regra rollout → 30% → *Salvar regras*. Após o polling (10 s), simular de novo: ~30% HR, sem deploy.
4. Ou: Experimentos → criar "IBM vs HR", vincular a `fornecedor-triagem` **no topo**, variações IBM/HR com pesos 90/10 → *Iniciar*.
   Depois, *Editar* → pesos 50/50.

## 7. Triagem Java

| Método | URL | Corpo |
|---|---|---|
| GET | http://127.0.0.1:8093/health | — |
| POST | http://127.0.0.1:8093/triagem | o cliente: `{"cliente_id":"123","pais":"BR","vip":true}` |
| POST | http://127.0.0.1:8093/lote | `{"clientes":[{...},{...}]}` (1 a 500) |
| POST | http://127.0.0.1:8093/simular | `{"count":100}` (clientes só com id aleatório, 1 a 500) |
| GET | http://127.0.0.1:8093/colecao/clientes?limite=20&filtro={...} | — (até 200) |
| POST | http://127.0.0.1:8093/colecao/clientes | `{"clientes":[{...}]}` (grava, até 5000) |
| POST | http://127.0.0.1:8093/colecao/processar | `{"filtro":{"segmento":"atacado"},"limite":500}` (até 5000) |
| POST | http://127.0.0.1:8094/atender e :8095/atender | o cliente JSON |

- `FeatureCache` busca o payload a cada `GB_POLL_SECONDS` (10 s) e grava `data/features.json` por troca atômica.
  Com o GrowthBook fora, `growthbook: offline` e o último snapshot continua valendo; no reinício o snapshot é lido antes de abrir a porta.
- `TriagemServer` avalia a flag `GB_ROUTING_FLAG` (padrão `fornecedor-triagem`) usando o cliente JSON como atributos.
  `id` = `cliente_id` se o cliente não trouxer `id` (é o atributo de hash padrão). `_id` do MongoDB é ignorado.
  Limites: 100 atributos por cliente, `cliente_id` de 1 a 128 caracteres.
  Valor diferente de `IBM`/`HR`, flag ausente ou erro → IBM (contingência).
- `/triagem` retorna 502 se o fornecedor escolhido não aceitar (sem tentar o outro). Só um lote roda por vez (429 se outro estiver em andamento).

Variáveis da triagem (ambiente do processo Java): `GB_FEATURES_URL`, `GB_POLL_SECONDS`, `GB_ROUTING_FLAG`, `GB_TLS_VERIFY`,
`GB_SNAPSHOT`, `TRIAGEM_PORT`, `IBM_URL`, `HR_URL`, `MONGO_URI`, `MONGO_DB`, `MONGO_DECISOES`, `MONGO_CLIENTES`, `MONGO_FILA`. Se mudar a porta, ajuste `TRIAGEM_URL` no `.env` do console.

Teste sem GrowthBook: `mkdir -p data && cp exemplos/features-90-10.json data/features.json`, rode a triagem sem
`GB_FEATURES_URL`. Teste de integração (Python, só biblioteca padrão, depois do build): `python testes/testar.py`.

## 8. Rotas do console

| Rota | Endpoint do GrowthBook |
|---|---|
| POST /api/connect | GET /api/v1/environments |
| GET /api/features | GET /api/v2/features |
| POST /api/features | POST /api/v2/features |
| GET /api/features/:id | GET /api/v2/features/{id} |
| GET /api/features/:id/spec | GET /api/v2/features/{id} + GET /api/v1/experiments (exporta como JSON) |
| POST /api/features/spec/preview | GET /api/v2/features/{id} (só leitura) `{spec}` |
| POST /api/features/spec/apply | POST /api/v2/features, POST /api/v2/features/{id}, POST /api/v2/features/{id}/toggle `{spec, expectedDateUpdated?}` |
| POST /api/features/:id | POST /api/v2/features/{id} `{description, owner, tags, defaultValue}` |
| PUT /api/features/:id/rules | POST /api/v2/features/{id} `{rules}` (substitui todas) |
| POST /api/features/:id/toggle | POST /api/v2/features/{id}/toggle |
| POST /api/features/:id/archive | toggle + POST /api/v2/features/{id} `{archived}` |
| DELETE /api/features/:id | DELETE /api/v2/features/{id} (só arquivada) |
| GET / POST /api/experiments | GET / POST /api/v1/experiments (+ regra na flag se vincular) |
| GET /api/experiments/:id | GET /api/v1/experiments/{id} |
| POST /api/experiments/:id | POST /api/v1/experiments/{id} `{name, owner, hypothesis, hashAttribute, tags}` |
| POST /api/experiments/:id/traffic | POST /api/v1/experiments/{id} `{phases}` (pesos e cobertura da última fase) |
| POST /api/experiments/:id/archive | POST /api/v1/experiments/{id} `{archived}` |
| POST /api/experiments/:id/start, /stop | POST /api/v1/experiments/{id}/start, /stop |
| GET /api/triagem/health, POST /api/triagem/cliente, /lote, /simular | serviço Java (sem secret key) |
| GET / POST /api/triagem/colecao/clientes, POST /api/triagem/colecao/processar | serviço Java → MongoDB |

Exemplo `PUT /api/features/fornecedor-triagem/rules`:

```json
{
  "expectedDateUpdated": "2026-12-10T12:00:00.000Z",
  "rules": [
    { "type": "force", "value": "HR", "condition": "{\"vip\":true}", "allEnvironments": false, "environments": ["production"] },
    { "type": "rollout", "value": "HR", "coverage": 0.3, "hashAttribute": "id" }
  ]
}
```

`coverage` nas regras vai de 0 a 1. Em `/traffic`, pesos e cobertura são em %: `{"weights":[90,10],"coverage":100}`.

## Estrutura

```text
src/routes → src/controllers → src/services → src/clients/growthbook-api.client.js (1 método por endpoint)
src/services/feature-spec.service.js   flag como JSON ↔ formato da API (pré-visualizar / aplicar / exportar)
public/          tela (index.html, triagem.html, js/flags.js, js/flag-json.js, js/json-tools.js,
                 js/client-generator.js, js/triagem.js, js/experiments.js...)
sdk-sidecars/java/src/main/java/console/
  TriagemServer.java  FeatureCache.java  MongoSink.java  Tls.java  Fornecedores.java
  SdkSidecar.java (motor Java da aba Simulação)
postman/         coleção com todas as rotas
```

## Limites

- Só localhost e sem autenticação própria: a secret key fica na sessão do servidor. Não exponha à internet.
- Sem validar certificados (padrão), um intermediário na rede pode se passar pelo GrowthBook e ver a secret key. Use `GB_TLS_VERIFY=true` fora de rede confiável.
- Fornecedores simulados; sem retries nem fallback entre fornecedores.
- Decisões na fila em memória se perdem se o processo for morto à força (kill -9) com o MongoDB fora.
- O processamento de coleção lê até 5000 clientes por chamada; para coleções maiores, use filtros/lotes.
- Payload criptografado do SDK não é suportado pela triagem.
- A ordem e os tipos de regra seguem a API v2 de features (GrowthBook recente). Em versões antigas sem `/api/v2/features`, as rotas de flag falham.
