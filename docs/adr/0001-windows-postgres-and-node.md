# ADR 0001 — Runtime local Windows

Usar Node 26 LTS, npm 11 e PostgreSQL 18.7 x64. O ZIP da EDB indicado pelo PostgreSQL.org tem SHA-256 verificado. A aplicação inicia com o próprio usuário, em loopback, sem serviço do Windows. O ZIP e os binários ficam em `.tools/`. O cluster, configurações, caixa de e-mail e credenciais ficam em `%LOCALAPPDATA%/VistanologyOS/dev/`.

Drizzle Kit permanece na série estável. A dependência transitiva antiga de esbuild do carregador é substituída por uma versão corrigida e verificada por instalação limpa, auditoria e checagem de migrations.

As telas iniciais usam a tipografia de sistema para validar o fluxo sem buscar fontes externas. A decisão sobre a tipografia do produto permanece para a comparação visual.
