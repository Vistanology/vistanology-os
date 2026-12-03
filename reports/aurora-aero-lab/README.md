# Laboratório Aero

Base `fff5ba0`. A Central e o Laboratório Aero usam arte prismática própria. O painel abre pelo menu da conta sem trocar de clínica. As preferências usam armazenamento do navegador. O JSON exporta tema e ajustes de aparência.

## Arte

ImageGen integrado produziu a cena original. A marca Vistanology usa o asset do projeto. A imagem foi codificada em WebP, com 75.698 bytes na versão ampla e 22.402 bytes na versão móvel.

> Use case: stylized-concept. Asset type: wide atmospheric header for a real healthcare operating system called Vistanology Aurora. Generate a single original 3D optical artwork, no UI. A small cluster of four sculpted, thick, translucent prism-glass petals or droplets set on the RIGHT over crystal-clear water, iridescent edges, tiny refractions of cyan, azure, pale mint and violet, water ripples, soft distant hills and a clean open blue sky. Mature Frutiger Aero, subtle optical material, deep sapphire accents, precise high-quality product-render lighting. The left half should be uncluttered dark blue to host white text and a separate existing brand icon. Keep the lens shape entirely in right third at all crops. Landscape 3:2, clean premium native software art, no text, no watermark, no brand logos and no device mockup.

Os arquivos são `apps/web/public/aero-optical.webp` e `apps/web/public/aero-optical-mobile.webp`.

## Reprodução

```powershell
npm run test:e2e -- tests/browser/aero-lab.spec.ts tests/browser/hub.spec.ts
npm run test:pwa
```

As capturas usam dados sintéticos em `vista_test`, Edge e escala 1. A prova do painel cobre 14 viewports CSS de 320 × 568 a 3840 × 2160, incluindo 844 × 390. Os perfis de Playwright exercitam mouse em desktop e toque em emulação móvel.

Passaram 46 testes unitários e de integração, seis jornadas focadas do Laboratório e do Hub e três testes PWA. Lint, typecheck, build e `db:check` passaram. A varredura axe-core no diálogo encontrou zero ocorrências na amostra desktop Noite e mobile Dia. A avaliação de aparelho físico e leitor de tela permanece manual.
