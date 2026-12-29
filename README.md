<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/c2060216-3320-4efc-bc65-3316ee5c4a75

## Run Locally

**Prerequisites:**  Node.js 22.12 or newer


1. Install dependencies:
   `npm ci`
2. Set the `GEMINI_API_KEY` in `.env.local` to your Gemini API key. The app also works without one, see [The Tanya tab](#the-tanya-tab).
3. Run the app:
   `npm run dev`

`npm test` runs the tests, `npm run lint` checks the types.

## Run in GitHub Codespaces

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/devvvaaann/stockpilot-ai?quickstart=1)

The codespace installs everything, starts the app and opens it from port 3000.

To let Gemini answer there, add a secret named `GEMINI_API_KEY` in your [Codespaces settings](https://github.com/settings/codespaces), give it access to this repository, and restart the codespace.

## The Tanya tab

The owner asks in everyday Indonesian: "modal 500rb beli apa dulu?", "kalau ayam naik 20% masih untung?", "geprek sebaiknya dijual berapa?". The assistant works it out from the stock, recipes, suppliers and orders in the app.

- **The app does the sums.** Gemini only picks from ten tools in `src/ai/tools.ts` and writes the sentences. An amount that is in no tool result goes back to Gemini once, and if it is still there the owner sees a warning.
- **The owner decides.** The assistant can suggest a purchase, a stock note or a menu price. Nothing changes until the owner presses the button on the card, and an order still has to be approved in Pesanan.
- **It works without Gemini.** With no key, no internet or a used-up limit, the rules in `src/ai/localAgent.ts` answer with the same tools. Every answer says who wrote it.

With a key, each question goes to Google together with the numbers of the stall. The app asks Google not to store the conversation.

| Setting | Meaning | Without it |
| --- | --- | --- |
| `GEMINI_API_KEY` | Your key from [Google AI Studio](https://aistudio.google.com/apikey) | The app answers by itself |
| `GEMINI_MODEL` | The Gemini model that answers | `gemini-4-hydrogen` |
| `AI_LIMIT_PER_HOUR` | Questions to Gemini per visitor per hour | `60` |

On Vercel, add these under Settings, Environment Variables, and deploy again. `vercel.json` sends every `/api` address to `api/index.ts`, which uses the same code as the local server.
