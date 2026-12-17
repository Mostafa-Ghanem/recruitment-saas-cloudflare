# HireFlow 2D.1 prototype

An isolated, clickable design prototype for Phase 2D.1: My day, the hiring pipeline and the unified candidate profile. It uses only synthetic data kept in browser memory. It is not deployed, is not part of the TanStack app, and makes no API calls. Its only network requests are for Google Fonts.

Run it from the repository root:

```bash
python3 -m http.server 4173 -d preview/prototype-2d
```

Then open http://localhost:4173. You can also open `index.html` directly.

The **Prototype** controls in the top bar switch between the recruiter and interviewer roles and show the **Backend gaps** tags. Use the globe and moon buttons for language and theme, and the company button to switch between the Jeddah and Cairo examples. All state lives in the URL hash, for example `#v=pipeline&p=a1&x=1&l=en&th=dark`.

To regenerate the screenshots into `docs/recruitment/design-2d/screenshots`, run `node preview/prototype-2d/capture.mjs`.

The research, audit, information architecture, design tokens and the 2D.2–2D.8 plan are in [`docs/recruitment/design-2d/PHASE_2D1_UX_AR.md`](../../docs/recruitment/design-2d/PHASE_2D1_UX_AR.md).
