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
Run `task check` to reproduce the site job. Use `task` or `task --list`
to see the available commands.

Run `task start` to preview the site on port 8000, or choose another port
with `task start PORT=8080`. Use `task open` to open the running site.
`task stop` and `task clean` only stop the server recorded for this checkout.
If the PID file is missing, stop the original server manually.

- `task lint` validates both pages, local references, manifest icons, `CNAME`
  and the syntax of the webcam scripts.
- `task test` runs the webcam tests.

Pull requests also run the shared workflow checks and dependency review.

## Webcam player updates

[Renovate](.renovate.json) opens an hls.js update for manual review with the
npm manifest and lockfile. The site check will flag stale player files until
you refresh them. Run both commands on the update branch.

```sh
task update-hls
task check
```

`task update-hls` runs setup, copies the locked player and copyright notice,
preserves the Apache license terms and refreshes the script URL and integrity
hash. Review and commit the changes under `krakow-webcam/` on the same branch.
Check the license and try playback in a browser that uses hls.js before merging.

The browser loads the local bundle. CI checks it byte for byte against the
installed package and verifies the notice, version and integrity hash.
