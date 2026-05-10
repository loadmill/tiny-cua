import test from "node:test";
import assert from "node:assert/strict";

import { handleModelAction } from "../actions.js";

function createFakePage() {
  const calls = [];
  let currentUrl = "https://start.local/";

  return {
    calls,
    url() {
      return currentUrl;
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

test("visit_url normalizes bare hostnames", async () => {
  const page = createFakePage();

  const result = await handleModelAction(page, {
    action: "visit_url",
    url: "example.com",
  });

  assert.equal(result.isStopAction, false);
  assert.deepEqual(page.calls[0], ["goto", "https://example.com"]);
});

test("web_search navigates to Bing search", async () => {
  const page = createFakePage();

  await handleModelAction(page, {
    action: "web_search",
    query: "fara bank demo",
  });

  assert.deepEqual(page.calls[0], ["goto", "https://www.bing.com/search?q=fara%20bank%20demo&FORM=QBLH"]);
});

test("history_back calls browser back", async () => {
  const page = createFakePage();

  await handleModelAction(page, { action: "history_back" });

  assert.deepEqual(page.calls[0], ["goBack"]);
});

test("wait uses seconds from the action payload", async () => {
  const page = createFakePage();

  await handleModelAction(page, { action: "wait", time: 2 });

  assert.deepEqual(page.calls[0], ["waitForTimeout", 2000]);
});

test("type can focus, clear, type, and press enter", async () => {
  const page = createFakePage();

  await handleModelAction(page, {
    action: "type",
    coordinate: [300, 200],
    text: "hello",
    delete_existing_text: true,
    press_enter: true,
  });

  assert.deepEqual(page.calls[0], ["mouse.move", 300, 200]);
  assert.deepEqual(page.calls[1], ["mouse.click", 300, 200]);
  assert.match(page.calls[2][1], /^(Control|Meta)\+A$/);
  assert.deepEqual(page.calls.slice(3, 5), [
    ["keyboard.press", "Backspace"],
    ["keyboard.type", "hello"],
  ]);
  assert.deepEqual(page.calls[5], ["keyboard.press", "Enter"]);
});

test("scroll chooses page direction from pixels sign", async () => {
  const page = createFakePage();

  await handleModelAction(page, { action: "scroll", pixels: -50 });

  assert.deepEqual(page.calls[0], ["keyboard.press", "PageDown"]);
});

test("terminate stops without page activity", async () => {
  const page = createFakePage();

  const result = await handleModelAction(page, {
    action: "terminate",
    thoughts: "The task is complete.",
  });

  assert.equal(result.isStopAction, true);
  assert.deepEqual(page.calls, []);
});
