# Fase 10B.5.3-D - Boundary API <-> Executor

## Status

Decisao arquitetural concluida. Esta fase define o boundary; nao implementa endpoint, cliente HTTP, autenticacao, runtime ou integracao do Worker.

## 1. Auditoria do monorepo

O mapa atual e:

```text
@ciesa/contracts
  contratos puros de dominio e execucao
        ^
        | dependem API e Executor
@ciesa/shared
  fila Redis, sandbox, runtime adapter e runtimes preparatorios
        ^
        | dependem API e Executor
apps/api
  Express, PrismaSourceCodeProvider e acesso ao PostgreSQL
apps/executor
  Worker, fila e runtime adapter; sem Prisma e sem cliente HTTP
```

Dependencias observadas:

- `apps/api` e `apps/executor` nao dependem um do outro.
- `apps/executor` depende somente de `@ciesa/config`, `@ciesa/contracts` e `@ciesa/shared`.
- `PrismaSourceCodeProvider` e sua implementacao concreta pertencem a `apps/api`.
- `SourceCodeProvider` e o contrato publico em `@ciesa/contracts`.
- A injecao de dependencias existente e manual por construtor; nao ha framework de DI.
- Redis e usado para o `ExecutionJob`, nao existe RPC ou mensageria request/response.
- A configuracao atual nao possui URL de API interna, token de servico ou identidade service-to-service.
- JWT existente e voltado para usuarios da aplicacao; nao deve ser reutilizado como credencial do Executor.

Conclusao: `apps/executor` nao pode importar `apps/api`, Prisma, Express, controllers ou routes. Tambem nao existe uma implementacao atual que permita ao Worker obter o source code.

## 2. Alternativas analisadas

| Criterio | A - HTTP interno | B - Repositorio/Prisma no Executor | C - Mensageria intermediaria | Outra existente |
| --- | --- | --- | --- | --- |
| Boundary claro | Alto | Baixo | Medio | Nao encontrada |
| Acoplamento | Baixo, via contrato | Alto, via schema/banco | Medio, via protocolo novo | N/A |
| Seguranca | Boa com rede privada e credencial de servico | Banco exposto a mais um processo | Boa, mas exige ACL e novo fluxo | N/A |
| Testabilidade | Alta com fake provider/HTTP adapter | Media | Media | N/A |
| Manutencao | Baixa a media | Alta | Alta | N/A |
| Compatibilidade com o monorepo | Alta | Baixa | Baixa | N/A |
| Complexidade | Media | Media inicialmente, alta depois | Alta | N/A |
| Escalabilidade | Alta | Media | Alta | N/A |
| SourceCode fora da fila | Sim | Sim | Sim, se houver resposta separada | N/A |
| Independencia do Executor | Sim | Nao | Sim | N/A |

### Alternativa A - HTTP interno API -> Executor

O Executor usara um adapter que implementa `SourceCodeProvider`. Esse adapter fara uma chamada autenticada para uma rota privada da API. A API delegara ao `PrismaSourceCodeProvider`, que continuara resolvendo `attemptId -> submission -> sourceCode`.

Vantagens: separa processos e persistencia, permite testes por contrato, preserva o schema como responsabilidade da API e nao exige nova infraestrutura. O custo e a dependencia operacional da API durante a obtencao do codigo, que deve ser tratada com timeout e erros explicitos.

### Alternativa B - acesso compartilhado ao banco

Rejeitada. Adicionaria Prisma e conhecimento do schema ao Executor, duplicaria a responsabilidade de persistencia e criaria uma segunda implementacao de acesso a `Submission.sourceCode`. Isso viola a separacao atual entre API e Executor.

### Alternativa C - mensageria intermediaria

Rejeitada nesta fase. Redis existente transporta jobs, mas nao oferece um protocolo request/response para esta consulta. Criar correlation IDs, respostas, expiracao e ACL seria uma nova infraestrutura e um novo fluxo sem necessidade atual.

### Alternativa D - padrao existente

Nao encontrado. O padrao existente aplicavel e DI manual por construtor, nao um transporte entre servicos.

## 3. Decisao arquitetural

### Boundary escolhido

Um boundary HTTP interno, privado e autenticado, exposto pela API e consumido no Executor por um adapter que implementa `SourceCodeProvider`.

```text
ExecutionJob
    -> Worker
    -> SourceCodeProvider (porta)
    -> HttpSourceCodeProvider (adapter no Executor)
    -> HTTP privado autenticado
    -> API
    -> PrismaSourceCodeProvider
    -> Attempt -> Submission.sourceCode
```

O Worker recebera `SourceCodeProvider` por DI manual no construtor. Ele nao conhecera HTTP, Prisma, Express ou a rota interna. O bootstrap do Executor compora o adapter HTTP, o Worker e o runtime.

### Transporte

HTTP sobre a rede privada entre os servicos, usando uma rota interna que nao sera registrada como API publica. O transporte deve ser HTTPS quando houver transito fora de loopback/rede local confiavel. Nao sera usado o Redis para transportar o source code.

### Autenticacao

Autenticacao de servico para servico, separada do JWT dos usuarios. A primeira implementacao deve usar um token de servico fornecido por configuracao segura do ambiente, nunca hardcoded, e enviado como `Authorization: Bearer <service-token>` somente para a rota interna. O token deve ser validado pela API, ter permissao especifica de leitura de source code e ser rotacionavel.

O deployment futuro deve manter o endpoint em rede privada e restringir sua origem ao Executor. mTLS ou identidade gerenciada podem substituir o token quando a infraestrutura suportar isso, sem alterar o contrato de negocio.

### Contrato conceitual

Rota conceitual: `POST /internal/execution/source-code`.

Request:

```ts
type GetSourceCodeRequest = {
  attemptId: string;
};
```

O request aceita somente `attemptId`. Nao aceita `sourceCode`, `submissionId` ou `language`; esses valores devem ser resolvidos pela API a partir do Attempt persistido.

Response de sucesso:

```ts
type GetSourceCodeResponse = {
  submissionId: string;
  language: 'JAVA' | 'PYTHON';
  sourceCode: string;
};
```

O `sourceCode` atravessa este boundary somente em memoria durante a resposta e o processamento. Nao deve ser escrito em logs, Redis, Attempt, Dispatch ou qualquer persistencia adicional.

## 4. Erros e timeout

O protocolo deve transportar um envelope sem dados sensiveis:

```ts
type SourceCodeBoundaryError = {
  code:
    | 'UNAUTHORIZED'
    | 'FORBIDDEN'
    | 'ATTEMPT_NOT_FOUND'
    | 'SUBMISSION_NOT_FOUND'
    | 'SOURCE_CODE_UNAVAILABLE'
    | 'TIMEOUT'
    | 'COMMUNICATION_ERROR'
    | 'INTERNAL_ERROR';
  message: string;
};
```

Mapeamento minimo:

- credencial ausente/invalida: `401 UNAUTHORIZED`;
- servico autenticado sem permissao: `403 FORBIDDEN`;
- Attempt inexistente: `404 ATTEMPT_NOT_FOUND`;
- relacao com Submission inexistente: `404 SUBMISSION_NOT_FOUND`;
- source code vazio/indisponivel: `422 SOURCE_CODE_UNAVAILABLE`;
- timeout do cliente ou da API: `504 TIMEOUT`;
- falha de conexao, DNS ou resposta invalida: `502 COMMUNICATION_ERROR`;
- falha inesperada da API: `500 INTERNAL_ERROR`.

O adapter do Executor deve preservar a semantica desses erros para que o Worker possa decidir o tratamento em fase posterior. Nao converter todos os casos em erro generico nem logar o corpo do source code.

Timeout inicial recomendado para a chamada: 2 segundos, configuravel por ambiente e sempre limitado por um maximo definido. O timeout HTTP deve ser menor ou igual ao limite operacional do processamento do job. Nao pode haver request pendurado indefinidamente.

Logs permitidos: `attemptId`, `submissionId` quando ja conhecido, codigo do erro, status HTTP, duracao e correlation ID. O corpo da resposta e o `sourceCode` sao proibidos nos logs.

## 5. Responsabilidades

### API

- autenticar e autorizar o servico Executor;
- validar o request estrito;
- resolver `Attempt -> Submission`;
- obter o codigo pelo `PrismaSourceCodeProvider`;
- devolver somente o contrato definido;
- mapear erros sem expor detalhes internos ou source code;
- controlar observabilidade e limites do endpoint.

### Executor

- implementar futuramente o adapter HTTP de `SourceCodeProvider`;
- enviar apenas `attemptId` e a credencial de servico;
- aplicar timeout e validar a resposta;
- manter o codigo somente em memoria;
- nao importar API, Prisma ou Express;
- nao persistir nem reenviar o codigo para Redis.

### Worker

- receber `SourceCodeProvider` por DI;
- usar o `attemptId` do Job como referencia;
- solicitar o source code quando a fase de integracao for autorizada;
- construir, se necessario, contexto em memoria;
- entregar o contexto ao runtime futuro;
- continuar sem conhecer o transporte concreto.

## 6. ExecutionContext

O conceito sera necessario quando o Worker passar o codigo ao runtime, mas nao sera criado nesta fase. A forma prevista e:

```ts
type ExecutionContext = {
  attemptId: string;
  submissionId: string;
  language: 'JAVA' | 'PYTHON';
  sourceCode: string;
};
```

Esse tipo deve ser interno ao Executor/shared de execucao, nao parte de `@ciesa/contracts` nem do protocolo Redis. A decisao final de localizacao deve acompanhar a futura interface que recebera o contexto, mantendo-o fora dos contratos publicos de fila.

## 7. Invariantes preservadas

- `ExecutionJob` continua sem `sourceCode`.
- Redis continua sem `sourceCode`.
- Attempt continua sem copia de `sourceCode`.
- Executor nao importa `apps/api` nem acessa Prisma diretamente.
- contratos publicos continuam sem dependencias de Prisma, Express, Redis ou Docker.
- nao ha execucao Java/Python, compilacao, Sandbox.execute ou persistencia de resultado nesta fase.

## 8. Implementacao futura necessaria

Uma fase posterior devera, separadamente, definir e testar:

1. configuracao de URL e credencial do boundary sem segredo hardcoded;
2. rota privada da API e middleware de autenticacao de servico;
3. adapter HTTP que implementa `SourceCodeProvider`;
4. testes de contrato com HTTP fake, incluindo erros e timeout;
5. injecao do provider no Worker;
6. passagem do contexto em memoria ao runtime, sem alterar Job ou Redis.

Nenhum desses itens foi implementado nesta fase.