---
description: "Use when running, validating, or testing this Vite project. Prefer hot-reload dev workflow and avoid unnecessary rebuilds during test/debug loops."
name: "Vite Test Workflow"
---
# Vite Test Workflow

- Use `npx vite` for local development and validation loops.
- Assume hot reload is available; do not run full rebuilds as part of normal test/debug iterations.
- Only run a production build when explicitly requested for release validation or deployment checks.
- Prefer quick feedback commands over build commands while iterating on code changes.
