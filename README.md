# Homepage

Personal homepage hosted at [www.edgard.org](https://www.edgard.org)

Static site on GitHub Pages. Changes to `master` auto-deploy.

See the [contribution guide](CONTRIBUTING.md) for pull requests and the
[security policy](SECURITY.md) for private reports.

Pull requests review dependencies, validate both pages, local references,
manifest icons and `CNAME`, then run the webcam tests. To reproduce the checks
in a Python virtual environment with Node.js available, run

```sh
python -m pip install -r _scripts/requirements.txt
python _scripts/check_site.py
node --test krakow-webcam/*.test.mjs
```
