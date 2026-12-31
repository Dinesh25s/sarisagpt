# CONTRIBUTING.md

We welcome contributions aligned with verifiable robotics engineering, scientific honesty, and low-cost open-weight AI infrastructure.

## Core Principles
1. **Honesty Over Marketing:** Never hardcode mock metrics, fabricated papers, or simulated hardware results. Always surface exact test coverage and operational limitations.
2. **Permissive Open-Weight Clarity:** Document every new model's exact Hugging Face / provider ID, context length, parameter architecture, pricing, and license (marking any restricted license explicitly).
3. **Safety by Default:** All robotics actuation flags and code execution sandboxes must fail closed.
4. **Keep AWS Amplify Slim:** Ensure any Python-only code lives under `sarisa/`, `api/`, `workers/`, or `benchmarks/` and remains excluded in `next.config.ts`.

## Pull Request Checklist
- [ ] Updated relevant root docs (`ARCHITECTURE.md`, `MODEL_REGISTRY.md`, `IMPLEMENTATION_STATUS.md`, `CHANGELOG.md`).
- [ ] Added unit or integration tests (`tests/*.test.ts` for TypeScript, `tests/python/test_*.py` for Python).
- [ ] Verified `npm run typecheck && npm run lint && npm test`.
- [ ] Verified `.venv/bin/ruff check && .venv/bin/mypy && .venv/bin/pytest`.
- [ ] Confirmed no secrets or `.env` files are staged.
