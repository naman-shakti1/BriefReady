# BriefReady

BriefReady turns one vague client request into a clear, editable project brief.

Paste a message from a client (chat, email, or a freelance platform). BriefReady shows what the client **confirmed**, what is **unclear**, and what is **missing**, with the client's exact words beside every finding. It then drafts a brief, a checklist, and questions you can send back to the client.

BriefReady drafts and asks. It does not decide what the client wants. You review and edit everything before you share it.

---

## Features

- **Three-way review:** every requirement is labelled Confirmed, Unclear, or Missing.
- **Checked evidence:** each Confirmed item needs a quote that is found in the request and that rules judge to support it. Otherwise it is shown as Unclear. These rules do not understand meaning and can be wrong in both directions, so review every item.
- **Vague-word flags:** words such as "modern", "simple", "user-friendly", "quickly", and "ASAP" are highlighted, with a note on what needs clarifying.
- **Missing decisions:** the review checks for a deadline, a payment provider, a content owner, and acceptance criteria.
- **Editable draft brief:** unknown fields read "To be confirmed". You can edit every field.
- **Checklist and questions:** tick off checklist items, and edit, reorder by priority, add, or delete questions.
- **Copy:** copy the brief, the checklist, the questions, or everything.
- **Two analysis modes:**
  - **Rules preview** (default): simple visible rules, no AI, no key needed.
  - **AI analysis:** a Claude model reads the request. Every AI result goes through the same checks as the rules mode, so the AI cannot add facts that are not in the request.
- **Privacy by default:** nothing is saved. Requests are not written to the server log.

---

## Quick start (no AI key needed)

### Requirements
- **Node.js 18 or newer.** Check with `node --version`. Download from https://nodejs.org if needed.
- No other packages. The server uses only built-in Node.js features.

### Files
Put these files in one folder:
- `BriefReady_Server.js`
- `BriefReady_evidence.js`
- `BriefReady_Website.html`

### Run it

**Windows (Command Prompt)**
```
cd path\to\briefready
node BriefReady_Server.js
```

**macOS or Linux (Terminal)**
```
cd path/to/briefready
node BriefReady_Server.js
```

You should see:
```
BriefReady is running at http://localhost:8080
Analysis: rules preview (no AI key set)
```

Open **http://localhost:8080** in your browser. Click **Load example**, then **Analyse request**.

To stop the server, press **Ctrl+C** in the terminal.

### Use a different port
If port 8080 is busy:

- Windows (Command Prompt): `set PORT=8090` then `node BriefReady_Server.js`
- Windows (PowerShell): `$env:PORT=8090; node BriefReady_Server.js`
- macOS or Linux: `PORT=8090 node BriefReady_Server.js`

Then open http://localhost:8090.

---

## Turn on AI analysis

AI analysis needs an API key from an AI provider. The server currently supports the Anthropic API.

1. Create an API key at https://console.anthropic.com. Keep it secret.
2. Start the server with the key set as an environment variable.

**Windows (Command Prompt)**
```
set LLM_PROVIDER=anthropic
set LLM_API_KEY=your-key-here
set LLM_MODEL=claude-haiku-5-5
node BriefReady_Server.js
```

**Windows (PowerShell)**
```
$env:LLM_PROVIDER="anthropic"
$env:LLM_API_KEY="your-key-here"
$env:LLM_MODEL="claude-haiku-5-5"
node BriefReady_Server.js
```

**macOS or Linux**
```
export LLM_PROVIDER=anthropic
export LLM_API_KEY=your-key-here
export LLM_MODEL=claude-haiku-5-5
node BriefReady_Server.js
```

The terminal should say `Analysis: AI (claude-haiku-5-5)`. The page shows **AI analysis on** under the request box.

`LLM_MODEL` can be any model name your account can use. If the AI call fails with a model error, check the model name in your provider's documentation.

**Keep the key safe:** do not put it in the HTML, the JavaScript, or a file you share or upload. Set it only in the terminal session, or in your host's environment settings.

If `LLM_PROVIDER=anthropic` is set without a key, the server stops with a clear message instead of starting.

---

## Configuration

All settings are environment variables. Defaults are shown.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | Port the server listens on (1024 to 65535) |
| `LLM_PROVIDER` | `rules-preview` | `rules-preview` or `anthropic` |
| `LLM_API_KEY` | (none) | Required when `LLM_PROVIDER=anthropic`. Never logged or sent to the browser. |
| `LLM_MODEL` | `claude-haiku-5-5` | Model name for AI analysis |
| `LLM_BASE_URL` | `https://api.anthropic.com` | API address. Change only for testing or a proxy. |
| `LLM_TIMEOUT_MS` | `30000` | How long to wait for the AI (5,000 to 60,000) |
| `MAX_INPUT_CHARS` | `5000` | Maximum request length (500 to 10,000) |
| `RATE_LIMIT_PER_MIN` | `10` | Requests allowed per visitor per minute (1 to 100) |
| `EVIDENCE_MIN_SIMILARITY` | `0.85` | Threshold for fuzzy quote matching (0.5 to 1.0) |
| `TRUST_PROXY` | (off) | Set to `1` only behind a reverse proxy that appends `X-Forwarded-For`, so each visitor gets their own rate limit |
| `CORS_ORIGIN` | (none) | Allow one other website to call the API, for example `https://your-site.example` |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |

The server checks these settings at startup and refuses to start if one is invalid.

---

## API

Base address: `http://localhost:8080/api`

### `GET /api/health`
Returns server status and the analysis mode.

```json
{ "status": "ok", "version": "1.1.0", "provider": "rules-preview", "ai": false, "model": null }
```

### `POST /api/analyze`
Analyses one request. Send `Content-Type: application/json`.

Request:
```json
{ "requestText": "I need a modern e-commerce website for my clothing business. ..." }
```

Success (200): an object with `analysisId`, `engine` (`rules-preview` or `ai:<model>`), `original`, `requirements`, `vagueTerms`, `missingDecisions`, `brief`, `checklist`, `questions`, and `warnings`.

Errors use one shape:
```json
{ "error": { "code": "INPUT_TOO_LONG", "message": "This request is too long. Shorten it to 5,000 characters.", "retryable": false } }
```

| Code | HTTP | Meaning | Retry? |
|---|---|---|---|
| `EMPTY_INPUT` | 400 | Text is missing or only spaces | No |
| `INVALID_JSON` | 400 | Request body is not valid JSON, or has extra fields | No |
| `INPUT_TOO_LONG` | 413 | Text is over `MAX_INPUT_CHARS` | No |
| `RATE_LIMITED` | 429 | Too many requests. Wait for `Retry-After` seconds. | Yes |
| `PROVIDER_ERROR` | 502 | The AI service returned an error or could not be reached | Yes |
| `PROVIDER_TIMEOUT` | 504 | The AI service took longer than `LLM_TIMEOUT_MS` | Yes |
| `INVALID_AI_OUTPUT` | 502 | The AI reply did not match the required format, even after one retry | Yes |
| `INTERNAL_ERROR` | 500 | Something failed on the server | Yes |

---

## How an analysis works

1. **Check the input.** Text only, not empty, within the length limit. The rate limit is applied per visitor.
2. **Find the requirements.**
   - *Rules preview:* keyword rules find deliverables and features, and mark vague words.
   - *AI analysis:* the model returns requirements and missing decisions in a fixed JSON format. The server checks that format strictly. If the reply is not valid, the server asks once more. If it is still invalid, the server returns an error. It does not show a partial result.
3. **Check every quote.** The quote must be found in the request as whole words (small typos are tolerated; numbers and negations must match). A Confirmed item must also have its key words and numbers in that part of the request, with no sign that the client is rejecting it or undecided. Anything else is shown as Unclear.
   - *AI analysis only:* a second AI call then checks whether the client really asked for each item that is not Missing. It can only change Confirmed to Unclear. If the call fails or is unclear, affected items are shown as Unclear. This sends the request to the AI provider a second time.
4. **Find vague words and missing decisions.** The server scans the original text for vague words and missing decisions, whatever the mode.
5. **Build the brief.** The brief uses **Confirmed** items only. Empty fields read "To be confirmed".
6. **Build the checklist and questions,** sorted by priority.
7. **Check the response shape** before sending it.

The AI never writes the brief directly. It only labels requirements and quotes the client's words.

---

## Privacy

- Requests are processed for one analysis and are **not stored** by BriefReady.
- The server log records events (for example, "analysis_ok" and an error code). It never records request text, AI replies, or the API key.
- In **AI mode**, the request text is sent to the AI provider to be analysed. Tell your clients this if their information is sensitive, and do not paste information you are not allowed to share.
- A page refresh clears everything on the screen.

---

## Limits

- The rules preview is simple. It finds only the patterns it knows. Use AI mode for more varied requests.
- AI can miss details or misread text. Every result is a draft. Check it before you share it.
- The rate limit is kept in memory. It resets when the server restarts, and it counts visitors by IP address.
- The server is designed for a single machine. Before a public launch, put it behind a proper host, use HTTPS, and review the security settings.

---

## Troubleshooting

| What you see | What to do |
|---|---|
| `node` is not recognised | Install Node.js 18 or newer, then open a new terminal. |
| `Port 8080 is already in use` | Start on another port (see "Use a different port"). |
| Page says "could not reach the analysis service" | The server is not running. Start it again and keep its terminal open. |
| "Something went wrong on our side" | Check the terminal. A line with `"analysis_failed"` gives the reason. Check Node.js is version 18 or newer. |
| Page says "AI off" but you set a key | Restart the server in the same terminal where you set the variables. |
| Server stops with "LLM_API_KEY is required" | Set the key in the same terminal, or switch back to `LLM_PROVIDER=rules-preview`. |
| AI error "PROVIDER_ERROR" | Check the key, the model name, your account's access, and your internet connection. |
| Old page still showing after an update | Press Ctrl+Shift+R (Cmd+Shift+R on Mac) to reload without cache. |
| Page looks plain or broken | Open it through http://localhost:8080, not by double-clicking the HTML file. |

---

## Project files

| File | What it is |
|---|---|
| `BriefReady_Server.js` | The server: serves the website and the API. Run this. |
| `BriefReady_evidence.js` | Quote location and support checks, used by the server. |
| `BriefReady_Website.html` | The whole website in one file. The server serves it. |
| `BriefReady_body.html` | The page layout (source). |
| `BriefReady_style.css` | The styles (source). |
| `BriefReady_app.js` | The workspace logic: input, results, editing, copying (source). |
| `BriefReady_stage.js` | The hero animation (source). |
| `README.md` | This file. |

If you change any source file, rebuild `BriefReady_Website.html` by putting the CSS in the page head, the layout in the body, and the two scripts before the closing `</body>` tag.

---

## Testing

No packages are needed.

```
node --test test/unit.test.js test/http.test.js
node test/evaluate.js
node test/evaluate.js test/holdout.json
```

`evaluate.js` scores the evidence checker against hand-labelled cases. The HTTP tests start their own servers and a fake AI service.

The server can be tested without a real AI key. Run a small fake AI service on another port and point BriefReady at it with `LLM_BASE_URL`. The fake service must return a reply in the Anthropic message format, with a `content` list whose text is the JSON object described in the server's `SYSTEM_PROMPT`.

Useful checks:
- A valid reply is accepted, and a paraphrased quote is downgraded to Unclear.
- A reply without JSON returns `INVALID_AI_OUTPUT` (502).
- An unreachable AI service returns `PROVIDER_ERROR` (502).
- The API key and the request text never appear in the log.

---

## Licence and credits

Add your licence here before publishing. The hero animation, the layout, and the rules are original work for this project.
