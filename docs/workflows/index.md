# Workflows & Pipelines Index

This directory contains repeatable workflow definitions, automated CI/CD pipeline documentation, and multi-agent development guidelines.

## Automated Pipelines

- [CI/CD Pipelines Architecture](ci-cd-pipelines.md) - Single Source of Truth for all continuous integration and automated deployment pipelines.

## Development & Refactoring Guides

- [Audit loop: find, delegate, verify, repeat](audit-loop.md) - Default flow for improvement sweeps (UX, architecture, logic bugs, performance): strong orchestrator, cheap parallel implementers, evidence scripts, rounds until clean.
- [Local Dev Server with Docker Compose](dev-compose-workflow.md) - Guide for running and testing the Melodiq helper server locally via Docker Compose without external registries.
- [Maintaining the knowledge base](knowledge-base-maintenance.md) - OKF v0.2 rules for editing `docs/`: front matter, links, log, open questions, reports, archive.
- [Multi-agent workflow for lower token use](multi-agent-token-strategy.md) - When to delegate to scout, slice-implementer and gate-runner subagents; worked example #539.
- [SOLID Development & Refactoring Workflow](solid_development.md) - Practical guidelines for applying SOLID principles, avoiding God components, and conducting pre-coding reuse audits.
