# Contributing to KandoVoiceCue

Thank you for your interest in contributing to **KandoVoiceCue**!

## Development Workflow

1. Fork the repository and create a feature branch from `main`.
2. Install dependencies and start the local dev server:
   ```bash
   npm install
   npm run dev
   ```
3. Before opening a pull request, ensure type-checking, tests, and production builds pass:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
4. Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`).

## Contributor Licensing Terms

KandoVoiceCue is distributed under the **PolyForm Noncommercial License 1.0.0** (see [LICENSE](./LICENSE)).

By submitting a pull request or other contribution to this repository, you agree that:

- Your contribution is your original work (or you have the legal right to submit it).
- You license your contribution to the project and its maintainers under the **PolyForm Noncommercial License 1.0.0**, and grant the project copyright holders a perpetual, worldwide, non-exclusive, royalty-free right to distribute and relicense your contribution as part of KandoVoiceCue under both open-source and commercial licenses.
- All code must remain **100% client-side and privacy-first** — do not introduce server uploads, tracking telemetry, or third-party auth dependencies.
