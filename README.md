# Homepage

Personal homepage hosted at [www.edgard.org](https://www.edgard.org)

Static site on GitHub Pages. Changes to `master` auto-deploy.

Pull requests review dependency changes for known vulnerabilities and check both HTML pages, local references, the web manifest icons
and `CNAME`, then run the webcam tests. To reproduce the checks locally, install
`html5lib==1.1` in a Python virtual environment and run
`python .github/check_site.py` and `node --test krakow-webcam/*.test.mjs`.
