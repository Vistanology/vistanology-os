# V1.1 Visual Renaissance · verificação local

Data: 27/11/2026. Branch: v1.1-visual-renaissance. Fundação preservada em v1-foundation, commit aad0387.

## Resultado observado

| Verificação | Resultado |
|---|---|
| Linha de base anterior ao redesign | 30 integrações PostgreSQL, 4 jornadas Edge e 2 testes PWA passaram |
| Integração após as alterações | 31 testes passaram em PostgreSQL real |
| Jornada clínica completa | Passou em desktop 1440 e celular 390 |
| Jornada comercial | Passou em desktop e celular; repetida após as novas abas |
| PWA compilada | 2 testes passaram: instalação, atualização, offline, teclado e nove larguras |
| Typecheck / lint / build | Passaram |
| Migrations | 0045, 0046 e 0047 aplicadas; db:check passou |
| Dependências | npm audit reportou 0 vulnerabilidades no lockfile consultado |
| Demonstração | db:demo foi repetido com sucesso, preservando registros existentes |
| Restauração | 48 migrations; 63 tabelas com RLS forçado; contagens de origem e restauração coincidiram |
| Master Prompt | SHA256 FC6CA811ECE7D4D82C57D900C178616A5BA322B223036B9F3D9CE23763E86F66 preservado |

A restauração confirmou duas organizações, 12 pacientes sintéticos, 16 agendamentos e cinco obrigações financeiras. O backup permanece no diretório privado local; SHA256 77A221E693A2DE57DDC34D29ABDF90FD1E40AFBE4AE2F1C80CE9AE347F44F82E.

## Experiência implementada

Central pessoal com saudação, avatar, cargos reais, ambientes, produtos autorizados, compromissos, convites e acesso recente por conta. Login institucional, marcas vetoriais próprias e ícones PWA derivados da mesma marca.

Shell clínico por permissões, sidebar recolhível, troca rápida de clínica, breadcrumbs e navegação inferior mobile. Painel do dia com fila e pendências reais. Agenda temporal diária por profissional e semanal, mês e lista preservados, faixas de trabalho, intervalos, bloqueios, indicador de horário atual e diálogos contextuais. O arraste pede confirmação e mantém a verificação transacional existente.

Recepção com prioridade operacional, etapas, busca, filtros, tempo de espera e de atendimento, atualização SSE e conclusão em diálogo. Financeiro com pesquisa, filtros por modalidade, situação e vencimento, tabela desktop, cartões mobile e painel de lançamentos. Chat em duas áreas no desktop e navegação própria no celular. Catálogo, convênios, cadastros e demais módulos recebem o sistema visual comum. Administração comercial com diretório, busca no servidor e abas de cadastro, contratos, pagamentos e suporte. Página pública usa a identidade da clínica publicada.

## Falhas encontradas e corrigidas

- Botões sobrepostos no contexto mobile.
- Seletores de teste ambíguos após a nova navegação e a tabela financeira.
- Mensagens de erro atrás de diálogos modais.
- Grade semanal limitada a quatro consultas e sem eixo temporal adequado.
- Faixas de trabalho que não poderiam depender da permissão administrativa de revisão de escala. A leitura específica exige contexto, produto e permissão de agenda; testes negam outro contexto e conta sem direito.
- Organizações de vínculos inativos permaneciam no seletor; agora são filtradas explicitamente, com prova de revogação durante a sessão.
- A lista comercial limitada a 500 registros podia omitir a organização selecionada. Busca passou ao servidor, seleção é preservada e há indicação do limite. O teste insere 502 organizações dentro de uma transação revertida e verifica também a negativa para conta sem privilégio.
- Jornadas repetidas reutilizavam a ocupação histórica do mesmo profissional sintético. Cada jornada clínica passou a ter identidade própria; as restrições de conflito foram preservadas.

As novas funções SQL possuem search_path fixo, privilégio PUBLIC revogado e concessão explícita ao runtime. A identidade pública permanece condicionada à publicação da clínica. O administrador global continua sem vínculo clínico automático.

## Evidência visual e reprodução

A galeria index.html reúne as sete comparações. As imagens originais permanecem em before e after, sem retoque. comparisons contém composições integrais e a comparação Source Sans 3 / Segoe UI. desktop e mobile acrescentam as demais superfícies.

O script capture-visual.ts verifica ausência de rolagem horizontal externa em 320, 360, 390, 430, 768, 1024, 1280, 1440 e 1920 px nos módulos adicionais. A grade e a tabela podem rolar internamente. As capturas de página inteira podem mostrar a barra fixa mobile na altura do viewport original.

Com a API e o Vite de demonstração em execução:
- npx tsx scripts/capture-visual.ts
- python scripts/compare-visual.py

A composição exige Pillow, disponível no ambiente verificado. Os ícones podem ser reproduzidos com npx tsx scripts/render-brand-icons.ts. Nenhum desses scripts usa credenciais de pacientes ou envia mensagens externas.

## Prontidão e limites

A V1 e a reconstrução da experiência estão disponíveis para demonstração local com dados sintéticos. As jornadas verificam operações reais, não telas simuladas.

E-mail e WhatsApp seguem nos canais simulados identificados pela V1. Web Push externo, dispositivos físicos, tecnologia assistiva, políticas de privacidade e infraestrutura continuam dependências de homologação. A revisão visual local e os testes de teclado não constituem certificação WCAG nem auditoria de segurança independente. A avaliação comercial e artística final pertence ao fundador.

Não houve deploy, push público, contratação ou uso de dados reais.
