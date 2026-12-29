# Diário da Maya

Aplicação web *mobile-first* para acompanhamento clínico de crises convulsivas, medicações, peso e exames da Maya, hospedada em **Cloudflare Workers + Workers Static Assets + D1**.

## Funcionalidades

- **Acesso familiar com Nome + PIN (4–6 dígitos):** sessão persistente para uso ágil no celular, identificando quem registrou cada ocorrência.
- **Painel Admin:** gestão da ficha da Maya, contatos de emergência, protocolo de resgate, medicações contínuas, histórico de ajustes de dose, familiares/PINs e exportação de backup (JSON/CSV).
- **Registro rápido pós-crise (sem cronômetro):** data/hora, faixas de duração + minutos opcionais, tipo de crise, sinais observados, gatilhos/pré-crise, pós-crise, resgate e link de vídeo.
- **Ficha Clínica & Controle de Peso/Exames:** histórico de pesagens, consultas, exames e linha do tempo de ajustes de medicação.
- **Relatório Imprimível / PDF:** layout A4 de prontuário veterinário (`@media print`) filtrável por período.

## Desenvolvimento Local

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Configure o segredo local de sessão:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
   Edite `.dev.vars` definindo um `SESSION_SECRET` aleatório (mínimo 16 caracteres).
3. Aplique as migrações do D1 localmente:
   ```bash
   npm run db:migrate:local
   ```
4. Inicie o servidor local (Vite + Workers runtime):
   ```bash
   npm run dev
   ```

## Migrações no D1

Sempre que houver uma nova migração em `migrations/` (`0001_init.sql`, `0002_login_attempts.sql`, `0003_auth_rate_limits.sql`, `0004_medication_import_batches.sql`), aplique localmente com `npm run db:migrate:local` e, antes de publicar em produção, aplique remotamente com `npm run db:migrate:remote`.

## Deploy na Cloudflare

1. Autentique no CLI (`npx cf auth login`). O banco `diario-maya-db` (`195daa15-61a7-4ca1-8b42-a3c3237c2ca1`) e o domínio `maya.matheusgabsilva.digital` já estão configurados em `cloudflare.config.ts`.
2. Aplique as migrações no banco remoto:
   ```bash
   npm run db:migrate:remote
   ```
3. Configure o segredo de produção `SESSION_SECRET`:
   ```bash
   npx wrangler secret put SESSION_SECRET --name diario-maya
   ```
4. Faça o deploy:
   ```bash
   npm run deploy
   ```
