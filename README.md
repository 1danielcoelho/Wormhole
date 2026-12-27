# Wormhole

Walk through a wormhole whose two mouths stand on the same square, on a bridge that goes through it. See [PLAN.md](PLAN.md) for the physics and how it works.

- Run: `npm start`, then open <http://localhost:8000>. There is no build step and nothing to install.
- Test: `npm test`
- Check the shader against an independent calculation, look for seams, and measure the speed: `npm run check` (needs Chrome and a GPU). Add `accuracy`, `bridge`, `seams` or `speed` for only one of them.
- Take pictures of many situations: `node test/check/shoot.js [parts of names]`
- Deploy: push to `main`. The workflow publishes to <https://1danielcoelho.github.io/Wormhole/>.

MIT licensed, see [LICENSE](LICENSE).

`vendor/three.min.js` is three.js 0.188.0 ([its license](vendor/three.LICENSE.txt)), made from the npm package with
`bun build build/three.module.js --minify --outfile three.min.js`.
