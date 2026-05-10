![tiny-CUA logo](https://github.com/user-attachments/assets/de9ff2ea-8e42-4c9c-bced-99537352360f)

A minimal implementation of a browser-using agent on top of **Fara-7B**, using Node.js and Playwright. The project keeps the original tiny-CUA spirit, but now talks to a Fara-compatible `/v1/chat/completions` endpoint and executes the model's predicted browser actions locally.

https://github.com/user-attachments/assets/7d8b8e19-edf4-4a58-a4ad-00988bb2be07

## Goal
Automate web interactions in a browser with Node.js, Playwright, and **Fara-7B**. tiny-CUA can click, type, scroll, navigate, and stop at critical points by analyzing viewport screenshots and following Fara-style tool calls.

## How It Works
1. The agent launches a Playwright browser with a fixed Fara-aligned viewport of `1428x896`.
2. It navigates to a provided URL.
3. The user enters commands in the terminal, or the agent reads them from a text file if specified.
4. The current viewport screenshot and local conversation history are sent to a Fara-compatible chat completions endpoint.
5. The model returns reasoning text plus a single `<tool_call>...</tool_call>` block.
6. tiny-CUA parses the tool call and performs the predicted browser action locally in Playwright.
7. A fresh viewport screenshot and observation prompt are added to local history, and the loop continues until the model emits `terminate`, the max round limit is reached, or the response cannot be parsed.

## Run the Agent
1. Install dependencies:
   ```sh
   npm install
   ```
2. Install the Playwright browser:
   ```sh
   npx playwright install chromium
   ```
3. Configure the model endpoint in `.env`:
   ```sh
   cat <<'EOF' > .env
   FARA_BASE_URL=http://localhost:5000/v1
   FARA_API_KEY=not-needed
   FARA_MODEL=microsoft/Fara-7B
   EOF
   ```
4. Run tiny-CUA:
   ```sh
   node index.js
   ```

## Hosting Fara-7B
tiny-CUA expects an OpenAI-compatible chat completions endpoint.

### Local vLLM
The default configuration targets a local vLLM server:

```sh
vllm serve "microsoft/Fara-7B" --port 5000 --dtype auto
```

Then run the agent with the default `.env` above.

### Azure Foundry
If you deploy Fara-7B on Azure Foundry, override the endpoint and model:

```sh
node index.js \
  --base-url=https://your-endpoint.inference.ml.azure.com/v1 \
  --api-key=YOUR_API_KEY \
  --model=Fara-7B
```

### LM Studio or Ollama
LM Studio and Ollama can also work as long as they expose an OpenAI-compatible `chat/completions` API. Point `FARA_BASE_URL`, `FARA_API_KEY`, and `FARA_MODEL` at that server.

## Flags
- `--url=https://example.com/`
  Sets the initial URL to open. If not provided, a default test URL is used.

- `--save-har`
  Captures a HAR file of the session. When the session ends, `cua-session-<timestamp>.har` is created in the current directory.

- `--instructions=FILENAME` or `-i FILENAME`
  Reads commands from a text file, one line at a time. When the file is fully read, the agent continues in interactive mode unless one of the instructions was `exit`.

- `--base-url=http://localhost:5000/v1`
  Overrides `FARA_BASE_URL`.

- `--api-key=not-needed`
  Overrides `FARA_API_KEY`.

- `--model=microsoft/Fara-7B`
  Overrides `FARA_MODEL`.

- `--max-rounds=100`
  Limits how many tool-execution rounds the model can take per user task.

### Example
```sh
node index.js \
  --url=http://bank-demo.loadmill.com/ \
  --instructions=example-instructions.txt \
  --max-rounds=60
```

Sample `example-instructions.txt`:
```text
Start a new chat
Send a hello world message in the chat
Go back to the main page
Go to the agent login and login using a@b.com and the pass 123456
reply "ok" to the first message
exit
```

## Code Structure
- [index.js](/Users/rivi/ws/lm/tiny-cua/index.js)
  Runs the interactive CLI, parses flags, and launches one local Fara-style agent loop per user task.

- [agent.js](/Users/rivi/ws/lm/tiny-cua/agent.js)
  Manages local chat history, sends screenshots plus prompts to the model, parses `<tool_call>` blocks, and loops until termination.

- [fara.js](/Users/rivi/ws/lm/tiny-cua/fara.js)
  Builds the Fara-style system prompt, trims screenshot history, parses model output, and sends `chat/completions` requests.

- [actions.js](/Users/rivi/ws/lm/tiny-cua/actions.js)
  Executes the Fara action space in Playwright: `visit_url`, `web_search`, `type`, `left_click`, `mouse_move`, `scroll`, `key`, `history_back`, `wait`, `pause_and_memorize_fact`, and `terminate`.

- [browser.js](/Users/rivi/ws/lm/tiny-cua/browser.js)
  Launches Chromium with a Fara-aligned viewport and optional HAR capture.

## Behavior Notes
- Screenshots are **viewport-only**, not full-page, so model coordinates remain stable across turns.
- Conversation state is stored **locally** in this process rather than on the model server.
- The agent follows Fara's **critical point** behavior: it should stop before completing purchases, bookings, sign-ups, submissions, or other binding actions that require user permission or sensitive data.
- Compatibility aliases are supported for a few alternate action names such as `click`, `keypress`, `hover`, `input_text`, `sleep`, and `stop`.

## Testing
Run the automated checks with:

```sh
npm test
```

The test suite covers:
- Fara response parsing
- screenshot-history trimming
- action execution behavior
- a smoke test against a mocked `chat/completions` server
