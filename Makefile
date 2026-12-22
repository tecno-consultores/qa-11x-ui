# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# Canonical Rule Zero Makefile for qa-11x-ui (100% ephemeral non-root Docker)

.PHONY: help deps build qa-lint qa-unit qa-mutation qa-bats qa-e2e qa-lab qa-lab-e2e qa-all qa-clean \
	publish-mcp publish-mcp-dry publish-mcp-registry publish-mcp-registry-dry \
	lint unit bats e2e lab all clean

NODE_IMG := sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9
BASH_IMG := sinfallas/base-bash-qa@sha256:9aa9aff39303b33268917378585f1706cfec079a02aaabc6bf29c8df2cd5059d
QA_UID := $(shell id -u)
QA_GID := $(shell id -g)
COMPOSE_CMD := QA_UID=$(QA_UID) QA_GID=$(QA_GID) COMPOSE_PARALLEL_LIMIT=1 docker compose -f docker-compose.qa.yml
QA_OFFLINE ?= 0
DOCKER_NET_FLAG := $(if $(filter 1,$(QA_OFFLINE)),--network none,)
PNPM_OFFLINE_FLAG := $(if $(filter 1,$(QA_OFFLINE)),--offline --trust-lockfile,--prefer-offline)

help:
	@echo "qa-11x-ui — Rule Zero Ephemeral Docker Targets:"
	@echo "  make deps                     - Install locked pnpm dependencies inside pinned Node 26 Docker"
	@echo "  make build                    - Build single-file dist/app/studio.html + dist/server/index.js (offline)"
	@echo "  make qa-lint                  - Run ESLint, Prettier, tsc, vue-tsc, UI hygiene, ShellCheck, shfmt & +x (offline)"
	@echo "  make qa-unit                  - Run Vitest unit + MCP stdio protocol tests (>=95% cov, offline)"
	@echo "  make qa-mutation              - Run Stryker L08 mutation testing on security readers (MSI >=80%, offline)"
	@echo "  make qa-bats                  - Run BATS + rootless kcov (>=95%) on scripts/publicar-mcp.sh & preview-ui.sh (offline)"
	@echo "  make qa-e2e                   - Run Playwright + Axe WCAG 2.1 AA E2E suite at 1280x720 (offline)"
	@echo "  make qa-lab                   - Run embedded offline lab (<60s live MCP stdio on :ro fixtures + Zero-Footprint)"
	@echo "  make qa-lab-e2e               - Run embedded Playwright + Axe WCAG 2.1 AA lab on real fixture snapshots (offline)"
	@echo "  make qa-all                   - Execute build + qa-lint + qa-unit + qa-bats + qa-e2e serially (offline)"
	@echo "  make publish-mcp-dry          - Offline dry-run validation + pnpm pack --dry-run (QA-GIT-GATE-01)"
	@echo "  make publish-mcp-registry-dry - Offline MCP Registry server.json parity dry-run (QA-GIT-GATE-01)"
	@echo "  make publish-mcp              - Manual local npmjs publish inside ephemeral Docker (requires NPM_TOKEN)"
	@echo "  make publish-mcp-registry     - Manual local MCP Registry publish inside ephemeral Docker"
	@echo "  make qa-clean                 - Purge Level-1 technical caches while preserving reports & Docker images"

deps:
	@echo "📦 [Deps] Installing dependencies via pnpm in pinned Node 26 container..."
	@docker run --rm --restart=no $(DOCKER_NET_FLAG) --cap-drop=ALL --security-opt=no-new-privileges:true \
		-u "$(QA_UID):$(QA_GID)" \
		-e HOME=/tmp \
		-e PNPM_HOME=/tmp/pnpm \
		-e pnpm_config_store_dir=/tmp/.pnpm-store \
		-e pnpm_config_manage_package_manager_versions=false \
		-e pnpm_config_verify_deps_before_run=false \
		-v "$$(pwd):/app" \
		-w /app \
		$(NODE_IMG) \
		bash -c 'if [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile $(PNPM_OFFLINE_FLAG); else pnpm install $(PNPM_OFFLINE_FLAG); fi'

build:
	@echo "🏗️  [Build] Compiling single-file studio.html + MCP stdio server (offline)..."
	@$(COMPOSE_CMD) run --rm -T qa-ui bash -c 'pnpm --silent run build'
	@echo "✔ [Build] dist/app/studio.html & dist/server/index.js ready."

qa-lint: build
	@echo "🔍 [QA-Lint] Running ESLint, Prettier, tsc, vue-tsc, hygiene, ShellCheck, shfmt & +x (offline)..."
	@$(COMPOSE_CMD) run --rm -T qa-ui bash -c 'pnpm --silent run lint && pnpm --silent run typecheck && pnpm --silent run check:hygiene'
	@docker run --rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true \
		-u "$(QA_UID):$(QA_GID)" -e HOME=/tmp -v "$$(pwd):/repo:ro" -w /repo $(BASH_IMG) \
		bash -c 'shopt -s nullglob; files=(scripts/*.sh); if [ "$${#files[@]}" -gt 0 ]; then for f in "$${files[@]}"; do test -x "$$f"; done; shellcheck -x "$${files[@]}" && shfmt -i 2 -ci -d "$${files[@]}"; fi'
	@echo "✔ [QA-Lint] 0 warnings, 0 errors, hygiene & Bash checks green."

qa-unit: build
	@echo "🧪 [QA-Unit] Running Vitest (>=95% lines/branches) & MCP stdio contract tests (offline)..."
	@mkdir -p .agents/.cache/coverage && chmod 0700 .agents/.cache .agents/.cache/coverage
	@$(COMPOSE_CMD) run --rm -T qa-ui bash -c 'pnpm --silent run test:unit && if [ -f coverage/lcov.info ]; then cp coverage/lcov.info .agents/.cache/coverage/qa-11x-ui.info; fi'
	@echo "✔ [QA-Unit] Unit, component & MCP stdio protocol suites green."

qa-mutation: build
	@echo "👽 [QA-Mutation] Running Stryker L08 mutation testing (MSI >= 80%, offline)..."
	@$(COMPOSE_CMD) run --rm -T qa-ui bash -euo pipefail -c 'if ! command -v ps >/dev/null 2>&1; then mkdir -p /tmp/bin; printf "%s\n" "#!/bin/sh" "ppid=\"\"" "while [ \"\$$#\" -gt 0 ]; do case \"\$$1\" in --ppid) ppid=\"\$$2\"; shift 2 ;; *) shift ;; esac; done" "[ -n \"\$$ppid\" ] || exit 1; found=0" "for s in /proc/[0-9]*/status; do [ -r \"\$$s\" ] || continue; out=\"\$$(awk -v target=\"\$$ppid\" '\''/^Pid:/{p=\$$2} /^PPid:/{if(\$$2==target) print p}'\'' \"\$$s\")\"; if [ -n \"\$$out\" ]; then printf \"%s\\n\" \"\$$out\"; found=1; fi; done" "[ \"\$$found\" -eq 1 ]" >/tmp/bin/ps; chmod +x /tmp/bin/ps; export PATH="/tmp/bin:$$PATH"; fi; pnpm --silent run mutate'
	@echo "✔ [QA-Mutation] Stryker mutation gate >= 80% MSI certified."

qa-bats:
	@echo "🦇 [QA-BATS] Running BATS-core + rootless kcov (>=95%) on scripts/publicar-mcp.sh & scripts/preview-ui.sh (offline)..."
	@mkdir -p .agents/.cache/coverage && chmod 0700 .agents/.cache .agents/.cache/coverage
	@$(COMPOSE_CMD) run --rm -T qa-bash bash -euo pipefail -c '\
		kcov_out=/tmp/kcov-out; rm -rf "$$kcov_out"; \
		printf "%s\n" \
			"if [[ \"\$${KCOV_BASH_XTRACEFD:-}\" =~ ^[0-9]+\$$ ]] && [ -p \"/proc/\$${BASHPID}/fd/\$${KCOV_BASH_XTRACEFD}\" ]; then" \
			"  PS4='\''kcov@\$$""{BASH_SOURCE}@\$$""{LINENO}@'\''" \
			"  BASH_XTRACEFD=\"\$${KCOV_BASH_XTRACEFD}\"" \
			"  set -x" \
			"fi" >/tmp/kcov-env.sh; \
		printf "#!/usr/bin/env bash\nexport -n BASH_XTRACEFD 2>/dev/null || unset BASH_XTRACEFD\nexport BASH_ENV=/tmp/kcov-env.sh\nexec bats \"\$$@\"\n" >/tmp/run-bats.sh; \
		chmod +x /tmp/run-bats.sh; \
		rc=0; \
		env -u KCOV_BASH_XTRACEFD -u BASH_XTRACEFD -u BASH_ENV kcov \
			--bash-dont-parse-binary-dir \
			--bash-parse-files-in-dir=/app/scripts \
			--include-path=/app/scripts/publicar-mcp.sh,/app/scripts/preview-ui.sh \
			--exclude-pattern=/app/tests,/app/.agents,/app/.git,/tmp \
			-l 80,95 "$$kcov_out" /tmp/run-bats.sh tests/bats/ >/tmp/bats-tap.log 2>/tmp/kcov-stderr.log || rc=$$?; \
		cat /tmp/bats-tap.log; \
		if [ "$$rc" -ne 0 ]; then \
			if ! grep -q "^not ok " /tmp/bats-tap.log 2>/dev/null; then tail -n 40 /tmp/kcov-stderr.log >&2; fi; \
			exit "$$rc"; \
		fi; \
		/usr/bin/python3 -c "import json, os, pathlib, re, sys; r = pathlib.Path(sys.argv[1]); out_xml = pathlib.Path(sys.argv[2]); xf = [p for p in sorted(r.rglob(\"cobertura.xml\")) if not p.parent.is_symlink()]; mxf = [p for p in xf if p.parent.name == \"kcov-merged\"]; src = (mxf[0] if mxf else xf[0]) if xf else None; src is None and sys.exit(1); raw = src.read_text(encoding=\"utf-8\"); (\"<!ENTITY\" in raw.upper() or re.search(r\"<!DOCTYPE[^>]*\[\", raw, flags=re.I)) and sys.exit(\"Anti-XXE rejected\"); san = re.sub(r\"<!DOCTYPE\s+coverage\s+[^\s[\]<>][^[\]<>]*>\r?\n?\", \"\", raw, flags=re.I); out_xml.write_text(san, encoding=\"utf-8\"); os.chmod(out_xml, 0o600); jf = [p for p in sorted(r.rglob(\"coverage.json\")) if not p.parent.is_symlink()]; mjf = [p for p in jf if p.parent.name == \"kcov-merged\"] or jf; ds = [json.loads(p.read_text(encoding=\"utf-8\")) for p in mjf]; tot = sum(int(d.get(\"total_lines\", 0)) for d in ds); cov = sum(int(d.get(\"covered_lines\", 0)) for d in ds); pct = (cov * 100.0 / tot) if tot > 0 else 0.0; print(f\"Cobertura kcov: {pct:.2f}% ({cov}/{tot} líneas, umbral >= 95.0%)\"); sys.exit(0 if pct >= 95.0 else 1)" "$$kcov_out" ".agents/.cache/coverage/bash.xml"'
	@echo "✔ [QA-BATS] BATS + rootless kcov (>=95%) green."

qa-e2e: build
	@echo "🎭 [QA-E2E] Running Playwright + Axe WCAG 2.1 AA at 1280x720 (offline)..."
	@$(COMPOSE_CMD) run --rm -T qa-e2e node e2e/studio.e2e.mjs
	@echo "✔ [QA-E2E] Playwright + Axe WCAG 2.1 AA (Dark & Light, EN & ES) green."

qa-lab: build
	@echo "🧪 [QA-Lab] Running embedded offline lab (QA-LAB-11X-STD, live MCP stdio on :ro fixtures, Zero-Footprint)..."
	@docker run --rm --restart=no --network none --cap-drop=ALL --security-opt=no-new-privileges:true \
		-u "$(QA_UID):$(QA_GID)" -e HOME=/tmp -e QA_OFFLINE=1 \
		-v "$$(pwd):/app:ro" -w /app \
		$(NODE_IMG) node tests/lab/run-lab.mjs --json
	@echo "✔ [QA-Lab] Embedded offline laboratory certified (Zero-Footprint, R3 & R6 green)."

qa-lab-e2e: build
	@echo "🎭 [QA-Lab-E2E] Running Playwright + Axe WCAG 2.1 AA lab on real fixture snapshots (offline)..."
	@$(COMPOSE_CMD) run --rm -T qa-e2e node tests/lab/verify-studio-lab.e2e.mjs
	@echo "✔ [QA-Lab-E2E] Real-fixture Playwright + Axe lab certified."

qa-all: build qa-lint qa-unit qa-bats qa-e2e
	@echo "✅ [QA-All] Full serialized Rule Zero verification passed."

publish-mcp-dry:
	@QA_OFFLINE=1 ./scripts/publicar-mcp.sh --dry-run --skip-tests

publish-mcp-registry-dry:
	@QA_OFFLINE=1 ./scripts/publicar-mcp.sh --registry-only --dry-run

publish-mcp:
	@./scripts/publicar-mcp.sh

publish-mcp-registry:
	@./scripts/publicar-mcp.sh --registry-only

qa-clean:
	@./scripts/limpieza.sh

lint: qa-lint
unit: qa-unit
bats: qa-bats
e2e: qa-e2e
lab: qa-lab
all: qa-all
clean: qa-clean
