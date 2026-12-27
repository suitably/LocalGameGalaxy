---
type: Development Workflow
title: Local Dev Server with Docker Compose
description: Guide for running and testing the Melodiq helper server locally via Docker Compose without external registries.
resource: docker-compose.yml
tags: [workflow, docker, docker-compose, local-dev]
status: stable
generated:
  at: 2026-09-27T10:00:00Z
  by: previous-agent
verified:
  by: claude-code
  at: 2026-10-24T00:00:00Z
  method: '2026-10-18 audit: paths, links and identifiers resolved against code, content spot-checked; prose not re-verified line by line'
---

# Workflow: Local Dev Server with Docker Compose

## Purpose

Use this workflow to build and test the Melodiq helper server **locally**, without pulling the published Docker image from Docker Hub.

## Prerequisites

- Docker & Docker Compose installed
- `config.json` present in the `server/` directory (copy from `config.example.json` and customize)

## Steps

### 1. Verify `config.json`

```bash
cd server/
# If not already present:
cp config.example.json config.json
# Then adjust paths, tokens, etc.
```

> [!IMPORTANT]
> The `directories` fields in `config.json` should reference the container paths (e.g., `/music/songs`) that are mounted via volumes in `docker-compose.dev.yml`.

### 2. Start the Dev Container

```bash
cd server/
docker compose -f docker-compose.dev.yml up --build
```

- `--build` ensures that the image is rebuilt every time.
- Without `--build`, the cached image will be used.

### 3. Check the Server

Once started, the server is accessible at:

- HTTP: `http://localhost:3000`
- HTTPS: not served by the server itself — use the tunnel or a proxy ([secrets-management §4](../tech/secrets-management.md#4-https-for-phones))

### 4. Stop the Container

```bash
docker compose -f docker-compose.dev.yml down
```

## Differences from Production (`docker-compose.yml`)

| Feature           | Production                             | Dev                          |
| ----------------- | -------------------------------------- | ---------------------------- |
| Image Source      | `nexumia/nexumia-server:latest` (Pull) | Local build via `Dockerfile` |
| `restart` Policy  | `always`                               | `no`                         |
| `ALLOWED_ORIGINS` | `https://nexumia.de,...`               | Empty (all origins allowed)  |
| `NODE_ENV`        | `production`                           | `development`                |
| Container Name    | `nexumia-server`                       | `nexumia-server-dev`         |
