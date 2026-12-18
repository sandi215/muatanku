# SawerFiber

Tip jar for Indonesian creators on [Fiber Network](https://www.fiber.world)
(Nervos CKB, testnet). A fan opens a creator's page, enters an amount, a name
and a message, and pays a Fiber invoice — the tip settles in seconds over a
Fiber payment channel and appears instantly on the creator's live feed and
stream overlay. No banks, no big fees.

Built for the Fiber Network Product Hackathon "Show Me the Use Case"
(solo: Sandi Supriatna, Indonesia).

## Try it

Open the hosted page (GitHub Pages link in the repo description / About).

Modes (switcher in the top bar):

- **Demo (simulated)** — default on the hosted page. Clearly labelled
  simulation in your browser; no real payment. Click through the full flow:
  landing → tip page → pay → live feed / overlay → dashboard.
- **Browser node (real)** — a real Fiber node (WASM, `@nervosnetwork/fiber-js`)
  runs in your browser and connects to public testnet nodes over WSS. Fund its
  testnet address from the faucet and open a channel to tip for real
  (testnet CKB only). Note: this mode needs cross-origin isolation
  (COOP/COEP headers), which GitHub Pages does not set, so it may not boot
  on the hosted page — it is verified working when served with those headers.
- **Node (real)** — real Fiber payments between two local FNN testnet nodes
  via a local demo server. Only works when running the full stack locally.

Testnet only — no real money. The demo creator "Rani Putri" is a fictional
persona for the demo.

## What's in this repo

Static frontend only (vanilla JS, hash-routed SPA, no build step):
`index.html`, `app.js`, `style.css`, `browser.bundle.js` (Fiber WASM node
bundle), `test-browser.html`.
