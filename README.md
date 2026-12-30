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
2. Set the `GEMINI_API_KEY` in `.env.local` to your Gemini API key. The app also works without one, see [The Saran tab](#the-saran-tab).
3. Run the app:
   `npm run dev`

`npm test` runs the tests, `npm run lint` checks the types.

## Run in GitHub Codespaces

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/devvvaaann/stockpilot-ai?quickstart=1)

The codespace installs everything, starts the app and opens it from port 3000.

To let Gemini add suggestions there, add a secret named `GEMINI_API_KEY` in your [Codespaces settings](https://github.com/settings/codespaces), give it access to this repository, and restart the codespace.

## The Saran tab

The app works out what the owner can do for tomorrow and draws a graph with every suggestion. There is nothing to type.

- **Shopping.** A slider from no shopping to every portion plus spare stock, with the profit or loss of tomorrow drawn above it. The app finds the cheapest way to divide the shopping over the suppliers, delivery included.
- **Selling prices.** What each dish costs and earns, with buttons to try another price.
- **Market prices.** The price at which an ingredient makes tomorrow a loss.

Every graph has the same dashed line, *Balik modal*: the point where the day breaks even.

- **The app does the sums.** With a key, Gemini adds up to three suggestions of its own. It picks from the five tools in `src/ai/tools.ts` and writes the sentences, and the app draws the graph from its own result. A suggestion with an amount that is in no tool result goes back to Gemini once, and is left out if it is still wrong.
- **The owner decides.** Nothing changes until the owner presses the button, and an order still has to be approved in Pesanan.
- **It works without Gemini.** With no key, no internet or a used-up limit, the app shows the suggestions it works out itself.

With a key, the numbers of the stall go to Google when the tab opens, and again when the owner asks for new suggestions. The app asks Google not to store them. Each time takes up to six calls to Gemini.

| Setting | Meaning | Without it |
| --- | --- | --- |
| `GEMINI_API_KEY` | Your key from [Google AI Studio](https://aistudio.google.com/apikey) | The app makes the suggestions by itself |
| `GEMINI_MODEL` | The Gemini model that writes the extra suggestions | `gemini-4-hydrogen` |
| `AI_LIMIT_PER_HOUR` | Times one visitor may ask Gemini per hour | `30` |

On Vercel, add these under Settings, Environment Variables, and deploy again. `vercel.json` sends every `/api` address to `api/index.ts`, which uses the same code as the local server.
