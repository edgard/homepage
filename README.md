# Homepage

Personal homepage hosted at [www.edgard.org](https://www.edgard.org)

Static site on GitHub Pages. Changes to `master` auto-deploy.

See the [contribution guide](CONTRIBUTING.md) for pull requests and the
[security policy](SECURITY.md) for private reports.

## Local checks

With Task, Python 3 and Node.js installed, run `task setup` to create the
checker’s virtual environment and `task check` to reproduce the site job.

- `task lint` validates both pages, local references, manifest icons, `CNAME`
  and the syntax of the webcam scripts.
- `task test` runs the webcam tests.

Pull requests also run the shared workflow checks and dependency review.
