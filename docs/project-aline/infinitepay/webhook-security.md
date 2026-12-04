# Webhook InfinitePay

Cada conexão tem identificador e token aleatório da rota, armazenado como digest. Eles limitam a entrada na Inbox. O receptor valida os três identificadores, aplica limites de tamanho e volume e resolve a conta pela intenção. A confirmação depende da consulta oficial autenticada, executada em fila por outro papel do PostgreSQL.

A URL de retorno atende à navegação. O servidor não usa parâmetros de retorno para aprovar pagamentos. Uma confirmação após cancelamento ou expiração segue para conciliação. O segredo da rota precisa ficar fora de registros de proxy.
