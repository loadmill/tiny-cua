const keyMap = {
  "/": "Divide",
  "\\": "Backslash",
  ALT: "Alt",
  ARROWDOWN: "ArrowDown",
  ARROWLEFT: "ArrowLeft",
  ARROWRIGHT: "ArrowRight",
  ARROWUP: "ArrowUp",
  BACKSPACE: "Backspace",
  CAPSLOCK: "CapsLock",
  CMD: "Meta",
  CTRL: "Control",
  DELETE: "Delete",
  END: "End",
  ENTER: "Enter",
  ESC: "Escape",
  HOME: "Home",
  INSERT: "Insert",
  OPTION: "Alt",
  PAGEDOWN: "PageDown",
  PAGEUP: "PageUp",
  SHIFT: "Shift",
  SPACE: " ",
  SUPER: "Meta",
  TAB: "Tab",
  WIN: "Meta",
};

const modifierKeys = new Set(["Control", "Shift", "Alt", "Meta"]);

const actionAliases = {
  click: "left_click",
  hover: "mouse_move",
  input_text: "type",
  keypress: "key",
  sleep: "wait",
  stop: "terminate",
};

function getSelectAllShortcut() {
  return process.platform === "darwin" ? "Meta+A" : "Control+A";
}

function normalizeKey(key) {
  return keyMap[String(key).toUpperCase()] || String(key);
}

function normalizeCoordinate(coordinate) {
  if (!Array.isArray(coordinate) || coordinate.length < 2) {
    return null;
  }

  return [Number(coordinate[0]), Number(coordinate[1])];
}

function normalizeActionName(actionName) {
  const normalized = String(actionName || "").trim().toLowerCase();
  return actionAliases[normalized] || normalized;
}

async function focusCoordinate(page, coordinate) {
  const target = normalizeCoordinate(coordinate);
  if (!target) return null;

  const [x, y] = target;
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
  return target;
}

async function pressKeys(page, keys = []) {
  const mappedKeys = keys.map(normalizeKey);
  const modifiers = mappedKeys.filter((key) => modifierKeys.has(key));
  const normalKeys = mappedKeys.filter((key) => !modifierKeys.has(key));

  if (
    (mappedKeys[0] === "Meta" && mappedKeys[1] === "[") ||
    (mappedKeys[0] === "Alt" && mappedKeys[1] === "ArrowLeft")
  ) {
    await page.goBack();
    return;
  }

  for (const key of modifiers) {
    await page.keyboard.down(key);
  }

  for (const key of normalKeys) {
    await page.keyboard.press(key);
  }

  for (const key of modifiers.reverse()) {
    await page.keyboard.up(key);
  }
}

function normalizeUrl(url) {
  const value = String(url || "").trim();
  if (!value) return null;

  if (/^(https?:\/\/|file:\/\/|about:)/i.test(value)) {
    return value;
  }

  if (value.includes(" ")) {
    return `https://www.bing.com/search?q=${encodeURIComponent(value)}&FORM=QBLH`;
  }

  return `https://${value}`;
}

export function normalizeModelAction(action) {
  const normalizedAction = normalizeActionName(action.action || action.type);
  return {
    ...action,
    action: normalizedAction,
  };
}

export async function handleModelAction(page, action, state = { facts: [] }) {
  const normalized = normalizeModelAction(action);
  const { action: actionName } = normalized;

  let actionDescription = "";
  let isStopAction = false;

  switch (actionName) {
    case "visit_url": {
      const targetUrl = normalizeUrl(normalized.url);
      if (!targetUrl) {
        throw new Error("visit_url action is missing a URL.");
      }
      await page.goto(targetUrl);
      actionDescription = `I navigated to ${targetUrl}.`;
      break;
    }
    case "web_search": {
      const query = String(normalized.query || "").trim();
      const searchUrl = `https://www.bing.com/search?q=${encodeURIComponent(query)}&FORM=QBLH`;
      await page.goto(searchUrl);
      actionDescription = `I searched the web for "${query}".`;
      break;
    }
    case "history_back":
      await page.goBack();
      actionDescription = "I went back to the previous page.";
      break;
    case "mouse_move": {
      const target = normalizeCoordinate(normalized.coordinate);
      if (!target) {
        throw new Error("mouse_move action is missing coordinates.");
      }
      await page.mouse.move(target[0], target[1]);
      actionDescription = `I moved the mouse to (${target[0]}, ${target[1]}).`;
      break;
    }
    case "left_click": {
      const target = normalizeCoordinate(normalized.coordinate);
      if (!target) {
        throw new Error("left_click action is missing coordinates.");
      }
      await page.mouse.move(target[0], target[1]);
      await page.mouse.click(target[0], target[1]);
      actionDescription = `I clicked at (${target[0]}, ${target[1]}).`;
      break;
    }
    case "scroll": {
      const pixels = Number(normalized.pixels || 0);
      if (pixels > 0) {
        await page.keyboard.press("PageUp");
        actionDescription = "I scrolled up one page.";
      } else if (pixels < 0) {
        await page.keyboard.press("PageDown");
        actionDescription = "I scrolled down one page.";
      } else {
        actionDescription = "I did not scroll because the scroll amount was 0.";
      }
      break;
    }
    case "key": {
      const keys = Array.isArray(normalized.keys) ? normalized.keys : [];
      await pressKeys(page, keys);
      actionDescription = `I pressed the following keys: ${JSON.stringify(keys)}.`;
      break;
    }
    case "type": {
      const text = String(normalized.text || "");
      const hadCoordinate = await focusCoordinate(page, normalized.coordinate);

      if (normalized.delete_existing_text) {
        await page.keyboard.press(getSelectAllShortcut());
        await page.keyboard.press("Backspace");
      }

      await page.keyboard.type(text);

      if (normalized.press_enter !== false) {
        await page.keyboard.press("Enter");
      }

      actionDescription = hadCoordinate
        ? `I focused (${hadCoordinate[0]}, ${hadCoordinate[1]}) and typed "${text}".`
        : `I typed "${text}".`;
      break;
    }
    case "pause_and_memorize_fact": {
      const fact = String(normalized.fact || "").trim();
      if (fact) {
        state.facts.push(fact);
      }
      actionDescription = `I memorized the following fact: ${fact}`;
      break;
    }
    case "wait": {
      const seconds = Number(normalized.time ?? 3);
      await page.waitForTimeout(seconds * 1000);
      actionDescription = `I waited ${seconds} second${seconds === 1 ? "" : "s"}.`;
      break;
    }
    case "terminate":
      isStopAction = true;
      actionDescription = normalized.thoughts || "The task is complete.";
      break;
    default:
      throw new Error(`Unknown action: ${actionName}`);
  }

  if (!isStopAction) {
    await page.waitForLoadState("load", { timeout: 3_000 }).catch(() => {});
    await page.waitForTimeout(300);
  }

  return { isStopAction, actionDescription, state };
}

export async function getScreenshotAsBase64(page) {
  const screenshotBuffer = await page.screenshot({ type: "png" });
  return screenshotBuffer.toString("base64");
}
