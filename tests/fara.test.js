import test from "node:test";
import assert from "node:assert/strict";

import {
  buildFollowUpPrompt,
  createUserMessage,
  parseFaraResponse,
  trimMessageHistory,
} from "../fara.js";
import { normalizeModelAction } from "../actions.js";

test("parseFaraResponse extracts thoughts and tool call", () => {
  const parsed = parseFaraResponse(`I should search first.\n<tool_call>\n{"name":"computer_use","arguments":{"action":"web_search","query":"bank demo"}}\n</tool_call>`);

  assert.equal(parsed.ok, true);
  assert.equal(parsed.thoughts, "I should search first.");
  assert.deepEqual(parsed.toolCall.arguments, {
    action: "web_search",
    query: "bank demo",
  });
});

test("parseFaraResponse reports malformed tool payloads", () => {
  const parsed = parseFaraResponse(`Thinking...\n<tool_call>\n{"name":"computer_use","arguments":{"action":"web_search",}}\n</tool_call>`);

  assert.equal(parsed.ok, false);
  assert.match(parsed.error, /Invalid tool JSON/);
});

test("normalizeModelAction accepts fara compatibility aliases", () => {
  assert.equal(normalizeModelAction({ action: "click" }).action, "left_click");
  assert.equal(normalizeModelAction({ action: "keypress" }).action, "key");
  assert.equal(normalizeModelAction({ action: "sleep" }).action, "wait");
});

test("trimMessageHistory keeps text while capping screenshots to three", () => {
  const history = [
    createUserMessage({ text: "Original task", screenshotBase64: "aaa", isOriginal: true }),
    { role: "assistant", content: "Step 1" },
    createUserMessage({ text: "Screen 2", screenshotBase64: "bbb" }),
    { role: "assistant", content: "Step 2" },
    createUserMessage({ text: "Screen 3", screenshotBase64: "ccc" }),
    { role: "assistant", content: "Step 3" },
    createUserMessage({ text: "Screen 4", screenshotBase64: "ddd" }),
  ];

  const trimmed = trimMessageHistory(history, 3);
  const imageCount = trimmed
    .flatMap((message) => Array.isArray(message.content) ? message.content : [])
    .filter((part) => part.type === "image_url")
    .length;

  assert.equal(imageCount, 3);
  assert.equal(trimmed[0].role, "user");
  assert.deepEqual(trimmed[0].content, [{ type: "text", text: "Original task" }]);
});

test("buildFollowUpPrompt includes URL, observation, and memorized facts", () => {
  const prompt = buildFollowUpPrompt({
    currentUrl: "https://example.com/dashboard",
    observation: "I clicked the sign in button.",
    facts: ["account email is already filled"],
  });

  assert.match(prompt, /Current URL:/);
  assert.match(prompt, /Observation:/);
  assert.match(prompt, /Memorized facts:/);
});
