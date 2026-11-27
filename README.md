# Vistanology OS

Fundação compartilhada de identidade, organizações, acesso e produtos. O Vista Saúde usa essa fundação para gerir a operação administrativa de profissionais e clínicas brasileiras.

## Ambiente local Windows

Com Node 26 LTS, npm 11 e Edge:

```powershell
npm ci
npm run db:local
npm run db:migrate
npm run db:seed
```

A primeira execução baixa o ZIP oficial do PostgreSQL 18.7, verifica o SHA-256 e inicia o cluster em `127.0.0.1:55432`. Os binários ficam em `.tools/`. O cluster e as configurações individuais da API, worker e migrations ficam em `%LOCALAPPDATA%/VistanologyOS/dev`.

Em terminais separados, rode `npm run dev:api`, `npm run dev:worker` e `npm run dev:web`. Abra [127.0.0.1:5173](http://127.0.0.1:5173). Entre com `alex@vista-demo.test` e a senha sintética de `%LOCALAPPDATA%/VistanologyOS/dev/demo-password.txt`. Ela é gerada no primeiro seed. A conta pertence às duas organizações demonstrativas. As mensagens simuladas de verificação e recuperação ficam na subpasta `mail/`.

Para pausar o banco, rode `npm run db:local -- -Action stop`. Um novo `npm run db:local` reutiliza o cluster. Migrations e seeds podem ser reexecutados.

## Verificações

```powershell
npm run lint
npm run typecheck
npm run build
npm run db:check
npm test
npm run test:e2e
npm audit
```

Os testes usam `vista_test`. O Playwright precisa das portas locais 3001 e 5173 livres. Consulte o [escopo](docs/V1_SCOPE.md), o [estado](docs/IMPLEMENTATION_STATUS.md) e o [handoff](docs/AI_HANDOFF.md).
