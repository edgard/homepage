# Contributing to Homepage

## Report a problem or suggest a change

Search [existing issues](https://github.com/edgard/homepage/issues) first. Use the
[bug report or feature request form](https://github.com/edgard/homepage/issues/new/choose)
for public feedback. For a suspected vulnerability, follow the
[security policy](SECURITY.md) and report it privately.

Follow the [code of conduct](https://github.com/edgard/.github/blob/master/CODE_OF_CONDUCT.md) in project discussions.

## Open a pull request

Follow the [shared PR and title guidelines](https://github.com/edgard/.github/blob/master/CONTRIBUTING.md#open-a-pull-request).
The PR title becomes the squash commit subject. CI checks it again after edits.

Before merging, bring the branch up to date, resolve review conversations
and wait for the [required `Quality Gate`](.github/workflows/ci.yml) to pass.

Describe which page changes and what a visitor will notice. Merging to `master`
deploys the site through GitHub Pages.

## Get started

For visual changes, preview the affected page at narrow and wide screen
sizes. Check keyboard navigation for interactive elements and include a
screenshot when it helps explain the change.

## Developer commands

Install [Task](https://taskfile.dev/installation/) (`brew install go-task` on macOS).
With Python 3 and Node.js installed, run `task setup` then `task check`. Task keeps the Python dependencies in a local virtual environment.
Use `task --list` for the available commands.

## Check your change

Follow the [local checks in the README](README.md) to install the Python
dependencies, run `python _scripts/check_site.py` and test the webcam page
with `node --test krakow-webcam/*.test.mjs`. The [site check](_scripts/check_site.py)
validates both pages, local references, manifest icons and the custom domain.

## Check workflows

Follow the [shared workflow checks](https://github.com/edgard/.github/blob/master/CONTRIBUTING.md#check-workflows).
The [PR workflow](.github/workflows/ci.yml) pins the shared checks and keeps
this project’s tests and Quality Gate local.
