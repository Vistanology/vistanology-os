# Contratos implementados

Prefixo público `/api/public/v1`. A API deriva organização pelo slug e origem do adaptador. Mutações públicas mantêm controle de origem e limite por IP. A entrada web pode obter sessão opaca do servidor. O chamador sintético representa outra origem com o mesmo comando de domínio. Todo horário devolvido no contrato de retenção é serializado em UTC.

| Método e caminho | Contrato |
|---|---|
| `POST /sessions` | Emite sessão web aleatória de 256 bits, válida por 24 horas e persistida como hash. O cliente conserva a capacidade em memória até resolver a tentativa. Sessões revogadas, expiradas, forjadas ou de outro canal são rejeitadas. |
| `POST /clinics/:slug/holds` | Headers `x-booking-session` e `idempotency-key` UUID. Corpo estrito com profissional, procedimento, dia local, início ISO com offset e contato administrativo. Responde 201 em criação, 200 em replay e 409 para tentativa incompatível. |
| `POST /reservations/view` | Corpo `{ token }`. Status, motivo, ID, intervalo, prazo, fuso, versão, preço, sinal e moeda. Capacidade inválida/expirada retorna 404. |
| `POST /reservations/cancel` | Corpo `{ token }`. Cancela a retenção em prazo e repete sem efeito adicional. Recurso fora da janela retorna 409. |
| `POST /reservations/reschedule` | Corpo com token, dia e início. Troca transacional, sem ampliar prazo. Conflito mantém o intervalo original. |
| `GET /api/organizations/:organizationId/services/:serviceId/scheduling-policy` | Sessão verificada, produto ativo e permissão de configuração de clínica. Retorna política e versão. |
| `PUT /api/organizations/:organizationId/services/:serviceId/scheduling-policy` | Mesma autorização. Corpo `{ policy }` com dados de avaliação, automação, sinal, preço desconhecido e retenção. `null` desabilita a política. Atualizar termos incompatíveis com o preço conhecido retorna 422. |

Catálogo e disponibilidade reutilizam a superfície Aurora. O catálogo inclui `bookingMode` apenas onde existe configuração, para facilitar seleção de fluxo. A nova rota é dedicada a sinal positivo. Reservas sem sinal seguem a rota legada e a política de aprovação. A API antiga retorna conflito para procedimento com sinal obrigatório, e a aprovação administrativa não aceita o motivo financeiro. Preço, depósito e origem não fazem parte do payload público.

Idempotência usa a unicidade da chave de criação dentro da organização. O identificador interno deriva de HMAC com a sessão e a chave externa. A intenção normalizada é vinculada com digest separado. A capacidade de gestão é derivada com finalidade distinta e só seu hash vai ao banco. Reemitir exige a mesma sessão, a mesma chave, a mesma intenção e uma capacidade ainda acessível. O bearer de gestão tem validade própria, independente da sessão de criação. Rotacionar o segredo do servidor preserva a recuperação de reservas e reinicia os identificadores de rede derivados desse segredo. URLs e histórico persistido excluem os bearers do novo fluxo. Respostas com capacidade ou estado incluem `Cache-Control: no-store`.

O backend usa o endpoint autenticado para política e os endpoints públicos para exercício local. O wizard Aurora mantém o seu fluxo existente. Uma interface de venda para a nova jornada chega na fase do site.
