# Contributing to Quillfolio

Thanks for helping. Bug reports, ideas and code are all welcome.

## Before you start
- Search [existing issues](https://github.com/Diyan4444/Quillfolio/issues) first.
- For anything bigger than a small fix, open an issue before writing code.
- Security problems: don't open a public issue. Follow [SECURITY.md](SECURITY.md).
- This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up the project
Fork the repository, clone your fork, then:

```bash
npm ci
cp .env.example .env.local   # then fill in your own Supabase project
npm run dev
```

Never commit `.env.local`, Supabase keys or database passwords.

## Making a change
- Branch from `main`: `git checkout -b fix/short-description`.
- Keep each commit to one change, with a message that says what it does.
- Match the style of the code around your change.
- Database changes need a new numbered file in `supabase/migrations/`; never edit one that has been applied.
- Some tests need a real development Supabase project listed in `.test-projects`. Never point them at production.

Before you push, run:

```bash
npm run typecheck
npm run lint
npm test
```

## Pull requests
1. Push your branch and open a pull request against `main`.
2. GitHub Actions runs the checks; they should be green before merging.
3. Add a line to [CHANGELOG.md](CHANGELOG.md) under "Unreleased" if users will notice the change.

By submitting a contribution you agree that it is licensed under the project's
[Apache License 2.0](LICENSE).
