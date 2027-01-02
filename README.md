# edgard.org

Source for [my homepage](https://www.edgard.org) and the
[Kraków webcams](https://www.edgard.org/krakow-webcam/).
GitHub Pages publishes changes merged into `master`.

## Local preview

With [Task](https://taskfile.dev/installation/), Python 3 and Node.js with npm
installed, run these commands from the repository root.

```sh
task setup
task start
task open
```

The site runs at [localhost:8000](http://localhost:8000). Use
`task start PORT=8080` for another port. Run `task stop` when you finish.
If the PID file is missing, stop the original server manually.

## Local checks

Run `task check` to validate both pages and run the webcam tests.
For layout changes, try narrow and wide screens and check keyboard navigation.

## Webcam player updates

On a Renovate branch that updates hls.js, refresh the local player from the
npm lockfile before merging.

```sh
task update-hls
task check
```

Review the bundle, license, notice and integrity hash under `krakow-webcam/`.
Test playback in a browser that uses hls.js and commit the refreshed files
on the same branch.

[Contributing](https://github.com/edgard/.github/blob/master/CONTRIBUTING.md) · [Security policy](https://github.com/edgard/.github/blob/master/SECURITY.md) · [Report a vulnerability privately](https://github.com/edgard/homepage/security/advisories/new)
