# Release checklist

- Reproduce dependencies with `npm ci` and run `npm run check`.
- Install Playwright browsers and run the built preview tests.
- Verify an older workspace, an immediate reload while typing, a fresh subscription workspace, the documented billing totals and a restored backup. Save browser measurements separately from parallel functional tests.
- Include the generated empty cluster in the deployment. Confirm its response bytes match the hashed filename and test fallback initialization.
- Verify critical SQL, storage, accessibility and offline behaviors in each supported browser. Record failures alongside versions in the handoff.
- Publish the `dist/` static assets to the authorized host with HTTPS, correct MIME types, and caching rules.
- On the production URL, verify the first-run dataset, local persistence on refresh, asset paths, service worker registration, and restore workflow.
- Record the production URL and revision once the deployment has been verified.
