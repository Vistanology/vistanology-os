# Próxima tarefa Aurora

Aparências e comparação tipográfica implementadas. Estação própria e retornos guiados implementados/testados. Próximo: messenger (corrida em loadEarlier/send ao trocar conversa), pacientes e hub OS; concluir o restante do lote B e os lotes C–G. Manter agenda P0 verificada e novas evidências em reports/v1.2-aurora. Depois concluir lotes C–G da diretiva, sem perder regras e módulos existentes. Ler V1.2_ACCEPTANCE.md antes de continuar. V1.2 ainda em desenvolvimento.

---

# Próximos passos

A reconstrução V1.1 está implementada e verificada localmente. A fundação continua preservada em v1-foundation (aad0387). Consulte git log -1 --oneline para o checkpoint atual na branch v1.1-visual-renaissance.

1. Percorrer a demonstração local com os perfis de proprietário, profissional, recepção e operador. A galeria reports/v1.1-visual-renaissance/index.html compara as sete telas e conserva as capturas completas.
2. Registrar a avaliação comercial do fundador, especialmente identidade, tipografia, densidade e uso diário. Ajustes dessa avaliação devem preservar os contratos e a regressão.
3. Realizar a auditoria técnica independente solicitada para a etapa seguinte; não confundir os testes locais com essa auditoria.
4. Homologar tecnologia assistiva e dispositivos físicos, incluindo instalação e notificações PWA.
5. Somente mediante autorização própria, escolher e homologar provedores externos, operação, infraestrutura e políticas antes de produção.

Para retomar o ambiente: npm run db:local, npm run db:migrate e npm run db:demo. Em terminais separados: npm run serve:api, npm run dev:worker e npm run dev:web. Deixe 3001 e 5173 livres para Playwright.

Estado, limites, comandos e resultados estão em AI_HANDOFF.md e reports/v1.1-visual-renaissance/verification.md. A ordem integral da atualização está em V1.1_IMPLEMENTATION_ORDER.md.
