# Vistanology OS

O Vista Saúde é o primeiro produto da Vistanology OS. Ele conecta agenda, pacientes, recepção, retornos, convênios, financeiro administrativo e comunicação em estabelecimentos isolados.

A V1.2 Aurora está em revisão local. Consulte o [checkpoint](docs/AI_HANDOFF.md), o [aceite](docs/V1.2_ACCEPTANCE.md), a [galeria](reports/v1.2-aurora-final/index.html) e o [guia do fundador](docs/GUIA_DO_FUNDADOR.md). O checkpoint V1.1 0342cb3 continua disponível.

## Ambiente local Windows

Requisitos de desenvolvimento incluem Node.js 26 LTS, npm 11 e Edge para os testes de navegador.

```powershell
npm ci
npm run db:local
npm run db:migrate
npm run db:demo
```

Na primeira execução, `db:local` verifica o ZIP oficial do PostgreSQL 18.7 e inicia o banco em `127.0.0.1:55432`. Os binários ficam em `.tools/`. O cluster, os segredos, as caixas de e-mail e os backups ficam em `%LOCALAPPDATA%\VistanologyOS\dev`.

Execute `npm run dev:local` em um terminal e mantenha-o aberto. Ele inicia API, worker e web, reinicia um processo que cair e registra seus PIDs em `%LOCALAPPDATA%\VistanologyOS\dev\process-health.json`. Consulte `npm run dev:status` em outro terminal para verificar banco e processos. O modo local supervisionado desativa envio Web Push externo. O Control Center mostra os estados reais da fila; confira **Atrasados após 5 min** para detectar um worker vivo que deixou de processar. Após reiniciar o Windows, execute `npm run db:local` e `npm run dev:local` novamente. Para depuração individual, `dev:api`, `dev:worker` e `dev:web` continuam disponíveis.

Abra [Vista Saúde local](http://127.0.0.1:5173). Use `alex@vista-demo.test` e a senha gerada em `%LOCALAPPDATA%\VistanologyOS\dev\demo-password.txt`. A [demonstração](docs/DESMONSTRACAO.md) indica as outras contas sintéticas e suas jornadas.

Para testar a instalação da PWA, use `npm run build` e `npm run preview --workspace @vistanology/web` no lugar de `dev:web`. As duas opções reutilizam a API e o worker. O ambiente local usa entrega simulada de e-mail e WhatsApp. O Web Push opcional requer VAPID e configuração privada na API e no worker. Por padrão, a central mantém os avisos internos.

Rode `npm run db:local -- -Action stop` para parar o cluster. A próxima inicialização reutiliza o banco. `npm run db:seed` prepara contas e vínculos básicos. `npm run db:demo` adiciona o cenário completo.

## Verificações

```powershell
npm run lint
npm run typecheck
npm run build
npm run db:check
npm test
npm run test:e2e
npm run test:pwa
npm audit
npm run db:verify-restore
```

As suítes usam `vista_test`. Deixe as portas 3001 e 5173 livres durante Playwright. A verificação de restauração usa uma nova base local derivada de `vista_dev`.

## Experiência V1.1

A reconstrução visual está disponível para demonstração local. Veja a [galeria antes/depois](reports/v1.1-visual-renaissance/index.html), o [sistema visual](docs/DESIGN_SYSTEM.md) e a [verificação local](reports/v1.1-visual-renaissance/verification.md).

Com API e Vite de demonstração em execução, gere as capturas com `npx tsx scripts/capture-visual.ts`. Gere as comparações com `python scripts/compare-visual.py` (Pillow). A marca PWA é reproduzida com `npx tsx scripts/render-brand-icons.ts`.

Consulte o [escopo](docs/V1_SCOPE.md), o [estado](docs/IMPLEMENTATION_STATUS.md), a [privacidade e retenção](docs/PRIVACIDADE_E_RETENCAO.md) e o [handoff](docs/AI_HANDOFF.md).
