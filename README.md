# Xonix

Cross-platform HTML5 Canvas arcade clone built with Vite and TypeScript.

## Deployment (GitHub Pages)

The repository deploys automatically to GitHub Pages on every push to `main`, and it can also be deployed manually from the **Actions** tab with **Deploy to GitHub Pages**.

One-time setup on GitHub.com:

1. Open **Settings → Pages → Build and deployment**.
2. Set **Source** to **GitHub Actions**.

The published site is then available at:

- `https://<username>.github.io/<repo-name>/`
- Italian UI: `https://<username>.github.io/<repo-name>/?lang=it`
- English UI: `https://<username>.github.io/<repo-name>/?lang=en`

For this repository, that is `https://giokap264.github.io/xonix/?lang=it`.

On GitHub Free, GitHub Pages is free only when the repository is **public**.

Production builds use Vite `base: './'`, so hashed JS/CSS assets load from the project subpath. Local development stays on `/`:

```bash
npm run dev
```

Then open `http://localhost:5173/?lang=it`.

If the site later moves to a custom domain served from the domain root, keep `base: './'` or set `base: '/'` in `vite.config.ts`.
