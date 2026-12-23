# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Cloudflare Workers + Workers Static Assets, Hono, React + Vite + Tailwind CSS, Cloudflare D1 (SQLite)

## Users

- **Familiares (Editores):** Pessoas da família que cuidam da Maya no dia a dia e acessam pelo celular para registrar crises após o episódio, consultar medicações vigentes e contatos de emergência, e gerar relatórios para o veterinário.
- **Admin (Gestor):** Responsável por configurar a ficha cadastral da Maya, gerenciar medicações contínuas e alterações de dose, definir o protocolo de resgate, gerenciar acessos (Nome + PIN) dos familiares e exportar backups.

## Product Purpose

Centralizar o registro clínico das crises convulsivas, medicações, peso e exames da cachorrinha Maya, transformando anotações do dia a dia em um histórico confiável e em um relatório imprimível/PDF pronto para consultas veterinárias.

## Positioning

Diário clínico familiar focado em preenchimento rápido pós-crise no celular (sem cronômetro, com botões rápidos de duração e sinais observados), identificação automática de quem registrou cada ocorrência, e geração nativa de prontuário A4 imprimível com histórico de crises cruzado com ajustes de medicação.

## Operating Context

- Uso frequente em celular por múltiplos familiares, inclusive logo após momentos de estresse pós-crise.
- Consulta rápida de protocolo de resgate e telefone do veterinário/clínica 24h na tela inicial.
- Uso em consultório veterinário (pelo celular ou via PDF/impressão A4 gerada diretamente no navegador).

## Capabilities and Constraints

- Login simplificado por **Nome + PIN curto (4 a 6 dígitos)** com sessão persistente no navegador.
- **Sem cronômetro** no fluxo de registro; duração preenchida manualmente após a crise.
- Módulos: Tela Inicial, Registro de Crise, Histórico/Timeline, Ficha Cadastral + Peso + Medicações + Exames, Relatório Imprimível/PDF (`@media print`), e Painel Admin.
- Vídeos das crises e PDFs de exames armazenados via links externos (Drive/Fotos/YouTube).
- Hospedagem em Cloudflare Workers + D1 dentro do plano gratuito.

## Product Principles

1. **Zero fricção pós-crise:** Registrar uma crise deve levar poucos toques no celular, sem etapas obrigatórias desnecessárias.
2. **Clareza clínica imediata:** Dias sem crise, protocolo de resgate e contatos de emergência visíveis logo na entrada.
3. **Rastreabilidade familiar:** Todo registro identifica quem da família anotou; configurações críticas ficam protegidas no Admin.
4. **Pronto para o veterinário:** O relatório imprimível sintetiza período, métricas, ajustes de medicação e histórico cronológico em formato de prontuário limpo.
