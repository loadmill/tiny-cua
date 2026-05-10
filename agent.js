import {
  buildFollowUpPrompt,
  buildSystemPrompt,
  createUserMessage,
  parseFaraResponse,
  sendFaraRequest,
  trimMessageHistory,
} from "./fara.js";
import { getScreenshotAsBase64, handleModelAction } from "./actions.js";

export async function runTask(page, {
  task,
  clientConfig,
  maxRounds,
  displayWidth,
  displayHeight,
  osName,
  log = console.log,
}) {
  const history = [];
  const state = { facts: [] };
  const systemPrompt = buildSystemPrompt({
    displayWidth,
    displayHeight,
    osName,
  });

  const initialScreenshotBase64 = await getScreenshotAsBase64(page);
  history.push(
    createUserMessage({
      text: task,
      screenshotBase64: initialScreenshotBase64,
      isOriginal: true,
    }),
  );

  for (let round = 0; round < maxRounds; round += 1) {
    const requestMessages = [
      { role: "system", content: systemPrompt },
      ...trimMessageHistory(history),
    ];

    const responseText = await sendFaraRequest({
      messages: requestMessages,
      clientConfig,
    });

    history.push({ role: "assistant", content: responseText });

    const parsed = parseFaraResponse(responseText);
    if (!parsed.ok) {
      log("[Message]", parsed.thoughts || responseText);
      log("[Error]", parsed.error);
      return {
        status: "parse_error",
        finalAnswer: parsed.thoughts || responseText,
        history,
        facts: state.facts,
      };
    }

    if (parsed.thoughts) {
      log("[Reasoning]", parsed.thoughts);
    }

    const actionArgs = parsed.toolCall?.arguments || {};
    log("[Action]", JSON.stringify(actionArgs));

    const actionResult = await handleModelAction(page, actionArgs, state);
    if (actionResult.actionDescription) {
      log("[Observation]", actionResult.actionDescription);
    }

    if (actionResult.isStopAction) {
      return {
        status: "completed",
        finalAnswer: parsed.thoughts,
        history,
        facts: state.facts,
      };
    }

    const screenshotBase64 = await getScreenshotAsBase64(page);
    history.push(
      createUserMessage({
        text: buildFollowUpPrompt({
          currentUrl: page.url(),
          observation: actionResult.actionDescription,
          facts: state.facts,
        }),
        screenshotBase64,
      }),
    );
  }

  log("[Message]", `Stopped after reaching the max round limit of ${maxRounds}.`);
  return {
    status: "max_rounds",
    finalAnswer: "",
    history,
    facts: state.facts,
  };
}
