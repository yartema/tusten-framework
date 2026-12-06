# CLAUDE.md

Полные инструкции для ИИ-агентов по этому проекту — в @AGENTS.md.

Коротко: проект на **tusten** (React 19 + Fastify 5 + Vite, SSR/SPA, файловый роутинг).
RSC и Server Actions не используются — все мутации идут через JSON-RPC 2.0 (`Service.call`).
Клиент не импортирует `server/**`; общий код — в `shared/`. Перед изменением кода прочитайте `AGENTS.md`.
