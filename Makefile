# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# Canonical Rule Zero Makefile for qa-11x-ui (100% ephemeral non-root Docker)

.PHONY: help deps build qa-lint qa-unit qa-e2e qa-all qa-clean lint unit e2e all clean

NODE_IMG := sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9
BASH_IMG := sinfallas/base-bash-qa@sha256:9aa9aff39303b33268917378585f1706cfec079a02aaabc6bf29c8df2cd5059d
QA_UID := $(shell id -u)
QA_GID := $(shell id -g)
COMPOSE_CMD := QA_UID=$(QA_UID) QA_GID=$(QA_GID) COMPOSE_PARALLEL_LIMIT=1 docker compose -f docker-compose.qa.yml
QA_OFFLINE ?= 0
DOCKER_NET_FLAG := $(if $(filter 1,$(QA_OFFLINE)),--network none,)
PNPM_OFFLINE_FLAG := $(if $(filter 1,$(QA_OFFLINE)),--offline,--prefer-offline)

help:
	@echo "qa-11x-ui — Rule Zero Ephemeral Docker Targets:"
	@echo "  make deps      - Install locked pnpm dependencies inside pinned Node 26 Docker"
	@echo "  make build     - Build single-file dist/app/studio.html + dist/server/index.js (offline)"
	@echo "  make qa-lint   - Run ESLint, Prettier, tsc, vue-tsc, UI hygiene, ShellCheck & shfmt (offline)"
	@echo "  make qa-unit   - Run Vitest unit + MCP stdio protocol tests (>=95% cov, offline)"
	@echo "  make qa-e2e    - Run Playwright + Axe WCAG 2.1 AA E2E suite at 1280x720 (offline)"
	@echo "  make qa-all    - Execute build + qa-lint + qa-unit + qa-e2e serially (offline)"
	@echo "  make qa-clean  - Purge Level-1 technical caches while preserving reports & Docker images"

deps:
	@echo "📦 [Deps] Installing dependencies via pnpm in pinned Node 26 container..."
	@docker run --rm --restart=no $(DOCKER_NET_FLAG) --cap-drop=ALL --security-opt=no-new-privileges:true \
		-u "$(QA_UID):$(QA_GID)" \
		-e HOME=/tmp \
		-e PNPM_HOME=/tmp/pnpm \
		-e pnpm_config_store_dir=/tmp/.pnpm-store \
		-e pnpm_config_manage_package_manager_versions=false \
		-v "$$(pwd):/app" \
		-w /app \
		$(NODE_IMG) \
		bash -c 'if [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile $(PNPM_OFFLINE_FLAG); else pnpm install $(PNPM_OFFLINE_FLAG); fi'

build:
	@echo "🏗️  [Build] Compiling single-file studio.html + MCP stdio server (offline)..."
	@$(COMPOSE_CMD) run --rm -T qa-ui bash -c 'pnpm --silent run build'
	@echo "✔ [Build] dist/app/studio.html & dist/server/index.js ready."

qa-lint: build
	@echo "🔍 [QA-Lint] Running ESLint, Prettier, tsc, vue-tsc, hygiene, ShellCheck & shfmt (offline)..."
	@$(COMPOSE_CMD) run --rm -T qa-ui bash -c 'pnpm --silent run lint && pnpm --silent run typecheck && pnpm --silent run check:hygiene'
	@docker run --rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true \
		-u "$(QA_UID):$(QA_GID)" -e HOME=/tmp -v "$$(pwd):/repo:ro" -w /repo $(BASH_IMG) \
		bash -c 'shopt -s nullglob; files=(scripts/*.sh); if [ "$${#files[@]}" -gt 0 ]; then shellcheck -x "$${files[@]}" && shfmt -i 2 -ci -d "$${files[@]}"; fi'
	@echo "✔ [QA-Lint] 0 warnings, 0 errors, hygiene & Bash checks green."

qa-unit: build
	@echo "🧪 [QA-Unit] Running Vitest (>=95% lines/branches) & MCP stdio contract tests (offline)..."
	@mkdir -p .agents/.cache/coverage && chmod 0700 .agents/.cache
	@$(COMPOSE_CMD) run --rm -T qa-ui bash -c 'pnpm --silent run test:unit && if [ -f coverage/lcov.info ]; then cp coverage/lcov.info .agents/.cache/coverage/qa-11x-ui.info; fi'
	@echo "✔ [QA-Unit] Unit, component & MCP stdio protocol suites green."

qa-e2e: build
	@echo "🎭 [QA-E2E] Running Playwright + Axe WCAG 2.1 AA at 1280x720 (offline)..."
	@$(COMPOSE_CMD) run --rm -T qa-e2e node e2e/studio.e2e.mjs
	@echo "✔ [QA-E2E] Playwright + Axe WCAG 2.1 AA (Dark & Light) green."

qa-all: build qa-lint qa-unit qa-e2e
	@echo "✅ [QA-All] Full serialized Rule Zero verification passed."

qa-clean:
	@./scripts/limpieza.sh

lint: qa-lint
unit: qa-unit
e2e: qa-e2e
all: qa-all
clean: qa-clean
