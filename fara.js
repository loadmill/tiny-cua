import dotenv from "dotenv";

dotenv.config();

export const DEFAULT_FARA_BASE_URL = "http://localhost:5000/v1";
export const DEFAULT_FARA_API_KEY = "not-needed";
export const DEFAULT_FARA_MODEL = "microsoft/Fara-7B";
export const DEFAULT_MAX_IMAGES = 3;

const MAX_URL_LENGTH = 100;

const FARA_TOOL = {
  type: "function",
  function: {
    name: "computer_use",
    description: "",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          description: [
            "The action to perform.",
            "Available actions:",
            "* `key`: Performs key down presses on the arguments passed in order, then key releases in reverse order.",
            "* `type`: Type a string of text on the keyboard.",
            "* `mouse_move`: Move the cursor to a specified (x, y) pixel coordinate on the screen.",
            "* `left_click`: Click the left mouse button.",
            "* `scroll`: Perform a directional page scroll.",
            "* `visit_url`: Visit a specified URL.",
            "* `web_search`: Perform a web search with a specified query.",
            "* `history_back`: Go back to the previous page in browser history.",
            "* `pause_and_memorize_fact`: Memorize a fact for future reference.",
            "* `wait`: Wait for the requested number of seconds.",
            "* `terminate`: End the task and report success or failure.",
          ].join("\n"),
          enum: [
            "key",
            "type",
            "mouse_move",
            "left_click",
            "scroll",
            "visit_url",
            "web_search",
            "history_back",
            "pause_and_memorize_fact",
            "wait",
            "terminate",
          ],
        },
        keys: {
          type: "array",
          description: "Required only by `action=key`.",
        },
        text: {
          type: "string",
          description: "Required only by `action=type`.",
        },
        press_enter: {
          type: "boolean",
          description: "Whether to press Enter after typing. Required only by `action=type`.",
        },
        delete_existing_text: {
          type: "boolean",
          description: "Whether to clear existing text before typing. Required only by `action=type`.",
        },
        coordinate: {
          type: "array",
          description: "The (x, y) coordinate. Required only by `action=left_click`, `action=mouse_move`, and optionally `action=type`.",
        },
        pixels: {
          type: "number",
          description: "Positive values scroll up, negative values scroll down. Required only by `action=scroll`.",
        },
        url: {
          type: "string",
          description: "The URL to visit. Required only by `action=visit_url`.",
        },
        query: {
          type: "string",
          description: "The query to search for. Required only by `action=web_search`.",
        },
        fact: {
          type: "string",
          description: "The fact to memorize. Required only by `action=pause_and_memorize_fact`.",
        },
        time: {
          type: "number",
          description: "The number of seconds to wait. Required only by `action=wait`.",
        },
        status: {
          type: "string",
          description: "The task status. Required only by `action=terminate`.",
          enum: ["success", "failure"],
        },
      },
      required: ["action"],
    },
  },
};

FARA_TOOL.function.description = `Use a mouse and keyboard to interact with a browser and inspect screenshots.
* This agent operates visually from screenshots and should rely on them to choose coordinates.
* The browser viewport is dynamic and only the visible viewport is shown in each screenshot.
* Some pages update slowly; if an action has no visible effect, prefer wait() and inspect the next screenshot before repeating it.
* Click buttons, icons, and links near their centers.
* If a popup is blocking progress, try key(keys=['Escape']) if clicking the close button does not work.
* For search bars and forms, type() may need press_enter=false so you can separately click the submit button.
* For calendar widgets and custom dropdowns, prefer clicking over typing unless the input clearly accepts text.`;

function trimTrailingSlash(value) {
  return value.replace(/\/+$/, "");
}

export function resolveClientConfig(overrides = {}) {
  return {
    baseUrl: trimTrailingSlash(
      overrides.baseUrl || process.env.FARA_BASE_URL || DEFAULT_FARA_BASE_URL,
    ),
    apiKey: overrides.apiKey || process.env.FARA_API_KEY || DEFAULT_FARA_API_KEY,
    model: overrides.model || process.env.FARA_MODEL || DEFAULT_FARA_MODEL,
  };
}

export function buildSystemPrompt({ displayWidth, displayHeight, osName }) {
  const toolJson = JSON.stringify(FARA_TOOL, null, 2);

  return `You are a web automation agent that performs actions on websites to fulfill user requests by calling tools.
* The browser viewport resolution is ${displayWidth}x${displayHeight}.
* You are running on ${osName}; use OS-appropriate keyboard shortcuts when needed.
* Stop execution at Critical Points. A Critical Point is any binding transaction or human communication that would require the user's permission or sensitive information, such as checkout, purchase, sign-up, email, call, booking confirmation, or job application submission.
* Solve the task as far as you safely can before that point. For example, you may add an item to cart, navigate to a booking page, or find contact details, but do not finalize the transaction.
* Whenever you intend to move the cursor or click, inspect the screenshot and choose coordinates from what is visibly rendered.

You are provided with function signatures within <tools></tools> XML tags:
<tools>
${toolJson}
</tools>

For each step, think briefly, then return exactly one tool call in JSON within <tool_call></tool_call> XML tags:
<tool_call>
{"name": "computer_use", "arguments": {"action": "<action-name>"}}
</tool_call>`;
}

export function createUserMessage({ text, screenshotBase64, isOriginal = false }) {
  return {
    role: "user",
    isOriginal,
    content: [
      {
        type: "image_url",
        image_url: {
          url: `data:image/png;base64,${screenshotBase64}`,
        },
      },
      {
        type: "text",
        text,
      },
    ],
  };
}

function cloneMessage(message) {
  return {
    ...message,
    content: Array.isArray(message.content)
      ? message.content.map((item) => {
          const clonedItem = { ...item };
          if (item.image_url) {
            clonedItem.image_url = { ...item.image_url };
          }
          return clonedItem;
        })
      : message.content,
  };
}

export function trimMessageHistory(history, maxImages = DEFAULT_MAX_IMAGES) {
  let remainingImages = maxImages;
  const trimmed = [];

  for (let index = history.length - 1; index >= 0; index -= 1) {
    const message = cloneMessage(history[index]);
    if (!Array.isArray(message.content)) {
      trimmed.push(message);
      continue;
    }

    const imageParts = message.content.filter((part) => part.type === "image_url");
    if (imageParts.length === 0) {
      trimmed.push(message);
      continue;
    }

    if (remainingImages > 0) {
      remainingImages -= imageParts.length;
      trimmed.push(message);
      continue;
    }

    message.content = message.content.filter((part) => part.type !== "image_url");
    if (message.content.length > 0) {
      trimmed.push(message);
    }
  }

  return trimmed.reverse().map(toRequestMessage);
}

export function toRequestMessage(message) {
  return {
    role: message.role,
    content: message.content,
  };
}

export function trimUrl(url, maxLength = MAX_URL_LENGTH) {
  if (!url || url.length <= maxLength) return url;
  return `${url.slice(0, maxLength - 3)}...`;
}

export function buildFollowUpPrompt({ currentUrl, observation, facts = [] }) {
  const lines = [];

  if (currentUrl) {
    lines.push(`Current URL: ${trimUrl(currentUrl)}`);
  }

  if (observation) {
    lines.push(`Observation: ${observation}`);
  }

  if (facts.length > 0) {
    lines.push(`Memorized facts: ${facts.join(" | ")}`);
  }

  lines.push("Here is the next screenshot. Think about what to do next.");
  return lines.join("\n");
}

function normalizeAssistantContent(content) {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((item) => item?.text || item?.content || "")
      .filter(Boolean)
      .join("");
  }

  return "";
}

export async function sendFaraRequest({ messages, clientConfig }) {
  const response = await fetch(`${clientConfig.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${clientConfig.apiKey}`,
      "api-key": clientConfig.apiKey,
    },
    body: JSON.stringify({
      model: clientConfig.model,
      messages,
      temperature: 0,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Fara request failed (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  const content = normalizeAssistantContent(payload?.choices?.[0]?.message?.content);

  if (!content) {
    throw new Error("Fara response did not include assistant content.");
  }

  return content;
}

export function parseFaraResponse(message) {
  const toolCallStart = message.indexOf("<tool_call>");
  const toolCallEnd = message.indexOf("</tool_call>");

  if (toolCallStart === -1 || toolCallEnd === -1 || toolCallEnd <= toolCallStart) {
    return {
      ok: false,
      thoughts: message.trim(),
      error: "Missing <tool_call> block.",
    };
  }

  const thoughts = message.slice(0, toolCallStart).trim();
  const toolCallText = message
    .slice(toolCallStart + "<tool_call>".length, toolCallEnd)
    .trim();

  try {
    const toolCall = JSON.parse(toolCallText);
    return {
      ok: true,
      thoughts,
      toolCall,
    };
  } catch (error) {
    return {
      ok: false,
      thoughts,
      error: `Invalid tool JSON: ${error.message}`,
      rawToolCall: toolCallText,
    };
  }
}
