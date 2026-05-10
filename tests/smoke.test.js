import test from "node:test";
import assert from "node:assert/strict";

import { runTask } from "../agent.js";

function createFakePage() {
  const calls = [];
  let currentUrl = "https://bank-demo.loadmill.com/";

  return {
    calls,
    url() {
      return currentUrl;
    },
    async screenshot() {
      return Buffer.from("fake-image");
    },
    mouse: {
      async move(x, y) {
        calls.push(["mouse.move", x, y]);
      },
      async click(x, y) {
        calls.push(["mouse.click", x, y]);
      },
    },
    keyboard: {
      async down(key) {
        calls.push(["keyboard.down", key]);
      },
      async up(key) {
        calls.push(["keyboard.up", key]);
      },
      async press(key) {
        calls.push(["keyboard.press", key]);
      },
      async type(text) {
        calls.push(["keyboard.type", text]);
      },
    },
    async goto(url) {
      currentUrl = url;
      calls.push(["goto", url]);
    },
    async goBack() {
      calls.push(["goBack"]);
    },
    async waitForTimeout(ms) {
      calls.push(["waitForTimeout", ms]);
    },
    async waitForLoadState(state, options) {
      calls.push(["waitForLoadState", state, options?.timeout]);
    },
  };
}

test("runTask loops through mocked chat-completions responses until terminate", async () => {
  const requestBodies = [];
  const responses = [
    'Search first.\n<tool_call>\n{"name":"computer_use","arguments":{"action":"visit_url","url":"example.com"}}\n</tool_call>',
    'Type the username.\n<tool_call>\n{"name":"computer_use","arguments":{"action":"type","coordinate":[100,200],"text":"hello","press_enter":false}}\n</tool_call>',
    'Submit the form.\n<tool_call>\n{"name":"computer_use","arguments":{"action":"left_click","coordinate":[150,250]}}\n</tool_call>',
    'The task is complete.\n<tool_call>\n{"name":"computer_use","arguments":{"action":"terminate","status":"success"}}\n</tool_call>',
  ];

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    requestBodies.push(JSON.parse(options.body));
    const content = responses.shift();

    return new Response(JSON.stringify({
      choices: [
        {
          message: {
            content,
          },
        },
      ],
    }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
      },
    });
  };

  const page = createFakePage();

  try {
    const result = await runTask(page, {
      task: "Open example.com and submit the form.",
      clientConfig: {
        baseUrl: "http://mocked.local/v1",
        apiKey: "test-key",
        model: "microsoft/Fara-7B",
      },
      maxRounds: 10,
      displayWidth: 1428,
      displayHeight: 896,
      osName: "Linux",
      log: () => {},
    });

    assert.equal(result.status, "completed");
    assert.equal(result.finalAnswer, "The task is complete.");
    assert.equal(requestBodies.length, 4);
    assert.equal(requestBodies[0].messages[0].role, "system");
    assert.match(requestBodies[0].messages[0].content, /1428x896/);
    assert.deepEqual(page.calls.filter((entry) => entry[0] === "goto")[0], ["goto", "https://example.com"]);
    assert.ok(page.calls.some((entry) => entry[0] === "keyboard.type" && entry[1] === "hello"));
    assert.ok(page.calls.some((entry) => entry[0] === "mouse.click" && entry[1] === 150 && entry[2] === 250));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
