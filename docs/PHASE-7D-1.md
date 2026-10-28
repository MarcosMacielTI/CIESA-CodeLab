# Fase 7D.1 — Abstração interna de Runtime por linguagem

## 1. Objetivo

Criar a abstração interna para runtimes específicos de linguagem, preparando Java e Python sem executar código, iniciar processos, acessar filesystem ou alterar o fluxo público de execução.

A arquitetura desta etapa é:

```text
Worker
   ↓
ExecutionRuntimeAdapter
   ↓
LanguageRuntime
   ├── JavaRuntime
   └── PythonRuntime
          ↓
       Sandbox
```

A etapa mantém o `ConcreteRuntimeAdapter` retornando publicamente `RUNTIME_NOT_IMPLEMENTED`.
Internamente, `prepare()` retorna `PREPARED` quando a validação e a preparação
lógica são válidas. Isso não significa compilação ou execução.

## 2. Contrato interno

O contrato interno `LanguageRuntime` fica em `packages/shared/src/language-runtime.ts`.

Ele possui:

- `language`, uma identificação controlada;
- `prepare(request)`, uma operação preparatória sem execução.

O request interno contém somente:

- `language: 'java' | 'python'`;
- `limits: ExecutionRuntimeLimits`.

Ele não contém:

- `sourceCode`;
- comandos;
- executáveis;
- argumentos;
- shell;
- volumes;
- host paths;
- secrets;
- credenciais.

O resultado interno possui somente:

- `status`: `NOT_IMPLEMENTED`, `PREPARED` ou `INFRASTRUCTURE_ERROR`;
- `errorCode` opcional.

Esse resultado não é um verdict de judge e não substitui `ExecutionRuntimeResult`.

## 3. Runtimes preparatórios

`JavaRuntime` e `PythonRuntime` implementam `LanguageRuntime` como stubs controlados.

Ambos:

- aceitam dependências por DI;
- recebem a abstração `ExecutionSandbox` nas dependências;
- não importam `dockerode`;
- não criam processos;
- não executam comandos;
- não acessam o sandbox;
- retornam `PREPARED` quando a preparação lógica é válida;
- não executam Java ou Python de forma real.

A dependência do sandbox fica preparada para fases futuras, mas a etapa 7D.1 não altera seu lifecycle.

## 4. Registry

`LanguageRuntimeRegistry` seleciona runtimes somente por valores controlados:

```text
java   → JavaRuntime
python → PythonRuntime
```

Valores como `ruby`, `python3` e `/bin/sh` são rejeitados.

O registry não aceita executável, comando, argumentos, imagem ou shell fornecidos pelo usuário.

## 5. Integração com o adapter público

O `ConcreteRuntimeAdapter` continua sendo o ponto de entrada público do runtime, mas agora utiliza o `LanguageRuntimeRegistry` de forma segura e não executável.

Sua responsabilidade atual continua sendo:

- validar `ExecutionRuntimeRequest`;
- resolver o runtime correto pela linguagem;
- invocar apenas `prepare(...)` no runtime interno;
- executar `create → inspect → destroy` do sandbox;
- realizar cleanup em falhas;
- retornar publicamente `RUNTIME_NOT_IMPLEMENTED` após uma preparação lógica válida.

Esse contrato é um ponto de integração interna que não introduz execução de Java/Python, compilação, shell, processos, Docker exec/run, filesystem arbitrário, acesso de rede ou acesso a `sourceCode`.

## 6. Segurança

Nenhum mecanismo de execução foi introduzido.

Não foram adicionados:

- `child_process`;
- `spawn`;
- `exec`;
- `execFile`;
- `fork`;
- shell;
- Docker CLI;
- Docker exec;
- Docker run;
- Docker socket;
- host mount;
- volume;
- acesso de rede;
- usuário configurável;
- executável configurável;
- `sourceCode` em contratos de execução.

`ExecutionJob`, Redis, Worker, `ExecutionRuntimeRequest`, `ExecutionRuntimeResult` e `ExecutionSandbox` permanecem sem `sourceCode`.

## 7. Testes

Os testes em `packages/shared/src/language-runtime.test.ts` cobrem:

- seleção de Java;
- seleção de Python;
- rejeição de linguagem não suportada;
- rejeição de executáveis arbitrários;
- resultado controlado do stub Java;
- resultado controlado do stub Python;
- dependency injection;
- mismatch entre linguagem solicitada e runtime;
- ausência de chamadas ao sandbox.

## 8. Fora do escopo

Não faz parte desta etapa:

- `javac`;
- `java`;
- `python`;
- `python3`;
- compilação;
- execução de código;
- execução de `sourceCode`;
- shell;
- filesystem do sandbox;
- escrita ou leitura de arquivos;
- Docker exec;
- Docker run;
- casos de teste;
- judge;
- comparação de saída;
- Verdict Engine;
- persistência;
- Prisma;
- API;
- frontend;
- Redis;
- alteração do `ExecutionJob`;
- alteração do Worker;
- alteração do Sandbox lifecycle.

## 9. Arquivos

Criados:

- `packages/shared/src/language-runtime.ts`;
- `packages/shared/src/language-runtime.test.ts`;
- `docs/PHASE-7D-1.md`.

Modificado:

- `packages/shared/src/index.ts`, somente para exportar a abstração.

Não alterados nesta etapa:

- `ExecutionJob`;
- Redis Queue;
- Worker;
- `ExecutionRuntimeRequest`;
- `ExecutionRuntimeResult`;
- `ExecutionRuntimeAdapter`;
- `ExecutionSandbox`;
- `DockerSandbox`;
- Prisma;
- API;
- frontend;
- Docker Compose.

## 10. Próxima etapa

A próxima etapa deverá definir a área temporária e as operações internas controladas do sandbox, ainda sem permitir comandos arbitrários ou execução de código.

Somente depois dessa base será possível avaliar imagens e runtimes de linguagem para compilação ou execução real.

## 11. Limitações conhecidas

- Java e Python ainda são somente stubs;
- não existe compilação;
- não existe execução;
- não existe shell, criação de processos, Docker exec/run, filesystem arbitrário ou acesso de rede;
- não existe execução de `sourceCode`;
- o `ConcreteRuntimeAdapter` já resolve o runtime por registry, mas apenas chama `prepare(...)` e não dispara processo algum;
- `ExecutionRuntimeResult` continua representando o resultado público controlado;
- a obtenção futura de `sourceCode` permanece fora desta etapa e não passa pelo Redis.
