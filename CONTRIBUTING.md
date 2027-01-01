# Contributing to Homepage

## Report a problem or suggest a change

Search [existing issues](https://github.com/edgard/homepage/issues) first. Use the
[bug report or feature request form](https://github.com/edgard/homepage/issues/new/choose)
for public feedback. For a suspected vulnerability, follow the
[security policy](SECURITY.md) and report it privately.

Follow the [code of conduct](CODE_OF_CONDUCT.md) in project discussions.

## Open a pull request

Use a [Conventional Commit](https://www.conventionalcommits.org/) title such as
`fix(api): handle missing inputs` or `docs: explain setup`. The title becomes the
squash commit subject. Choose `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`,
`refactor`, `revert`, `style` or `test`. A scope is optional. Put `!` before
the colon for a breaking change. CI checks the title again after edits.

Work on a branch based on `master`. Keep the change focused, explain why
it helps and link any related issue. Open the PR against `master`. In the PR
template, record what you tested and any checks you could not run.

Before merging, bring the branch up to date, resolve review conversations
and wait for the [required `Quality Gate`](.github/workflows/ci.yml) to pass.

Describe which page changes and what a visitor will notice. Merging to `master`
deploys the site through GitHub Pages.

## Get started

For visual changes, preview the affected page at narrow and wide screen
sizes. Check keyboard navigation for interactive elements and include a
screenshot when it helps explain the change.

## Check your change

Follow the [local checks in the README](README.md) to install the Python
dependencies, run `python _scripts/check_site.py` and test the webcam page
with `node --test krakow-webcam/*.test.mjs`. The [site check](_scripts/check_site.py)
validates both pages, local references, manifest icons and the custom domain.

## Check workflows

Run `actionlint -shellcheck shellcheck` and
`zizmor --offline --min-severity medium .github` from the repository root.
Quality Gate requires both checks. The [PR workflow](.github/workflows/ci.yml)
pins the tool images by digest.
