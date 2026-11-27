# Modelo relacional inicial

```mermaid
erDiagram
  AUTH_USER ||--o{ AUTH_ACCOUNT : autentica
  AUTH_USER ||--o{ AUTH_SESSION : inicia
  AUTH_USER ||--o{ MEMBERSHIP : possui
  AUTH_USER ||--o{ PLATFORM_GRANT : recebe
  ORGANIZATION ||--o{ MEMBERSHIP : agrega
  ORGANIZATION ||--o{ ORGANIZATION_ROLE : define
  MEMBERSHIP ||--o{ MEMBERSHIP_ROLE : recebe
  ORGANIZATION_ROLE ||--o{ MEMBERSHIP_ROLE : atribui
  ORGANIZATION_ROLE ||--o{ ROLE_PERMISSION : agrupa
  PERMISSION ||--o{ ROLE_PERMISSION : autoriza
  ORGANIZATION ||--o{ COMMERCIAL_CONTRACT : contrata
  PRODUCT ||--o{ COMMERCIAL_CONTRACT : identifica
  COMMERCIAL_CONTRACT ||--o{ PRODUCT_ENTITLEMENT : habilita
  ORGANIZATION ||--o{ AUDIT_EVENT : registra
  ORGANIZATION ||--o{ OUTBOX_EVENT : publica
  OUTBOX_EVENT ||--o| PROCESSED_EVENT : confirma
```

- Uma conta pode ingressar em várias organizações. Um vínculo é único por conta e organização. As chaves estrangeiras compostas vinculam cargos, eventos e contratos ao tenant correto.
- Vínculo, organização, contrato e produto têm estados próprios. A vigência do contrato é considerada na autorização.
- Identificadores são UUID. Instantes são armazenados como `timestamptz`. A configuração da organização guarda o identificador IANA de fuso.
- Auditoria aceita acréscimos pelo papel da aplicação. Metadados ofuscam o conteúdo privado e carregam identificação de autor, ação, recurso e correlação.
- O outbox persiste prazos, lease, tentativas, estado de falha, conclusão e recibo. A função de aquisição trabalha com `SKIP LOCKED`.
