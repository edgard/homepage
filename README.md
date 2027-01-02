# Homepage

Personal homepage hosted at [www.edgard.org](https://www.edgard.org)

Static site on GitHub Pages. Changes to `master` auto-deploy.

Follow the [shared contribution guide](https://github.com/edgard/.github/blob/master/CONTRIBUTING.md) and [security policy](https://github.com/edgard/.github/blob/master/SECURITY.md).
[Report a vulnerability privately](https://github.com/edgard/homepage/security/advisories/new).
Include the affected page path and browser version. Remove cookies, private
URL parameters, personal details and identifying images from any example.

For visible changes, name the affected page, browsers and screen sizes.
Preview narrow and wide layouts, check keyboard navigation and include a
redacted screenshot when useful.

## Local checks

With Task, Python 3 and Node.js with npm installed, run `task setup` to install
the checker and the locked hls.js package with lifecycle scripts disabled.
Run `task check` to reproduce the site job.

- `task lint` validates both pages, local references, manifest icons, `CNAME`
  and the syntax of the webcam scripts.
- `task test` runs the webcam tests.

Pull requests also run the shared workflow checks and dependency review.

## Webcam player updates

The [Renovate policy](.renovate.json) keeps hls.js updates under manual review. The runner’s
[update script](https://github.com/edgard/home-ops/blob/master/apps/selfhosted/renovate-operator/values.yaml)
refreshes the local bundle, copyright notice, cache key and integrity attribute
from the locked npm package. The browser continues to load the local file.

Run `task setup` and `task check` on the PR. The site checker compares the
vendored file byte for byte with the installed distribution and checks the
notice, version and integrity. Review license changes and try playback on
a browser that uses hls.js before merging a player update.
