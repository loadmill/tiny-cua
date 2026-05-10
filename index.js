import minimist from "minimist";
import readline from "readline";
import { readFile } from "fs/promises";
import { launchBrowser, display_width, display_height } from "./browser.js";
import { runTask } from "./agent.js";
import { resolveClientConfig } from "./fara.js";

function getOSName() {
  const osType = process.platform;
  if (osType === "darwin") return "macOS";
  if (osType === "win32") return "Windows";
  return "Linux";
}

const osName = getOSName();
const args = minimist(process.argv.slice(2));
const startUrl = args["url"] || "http://bank-demo.loadmill.com/";
const saveHar = args["save-har"] === true;
const instructionsFile = args.instructions || args.i || null;
const maxRounds = Number(args["max-rounds"] || args.maxRounds || 100);
const clientConfig = resolveClientConfig({
  baseUrl: '',
  apiKey: '',
  model: 'Fara-7B',
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function promptUser() {
  return new Promise((resolve) => rl.question("> ", resolve));
}

async function loadInstructionsFile(instructionsFile) {
  if (!instructionsFile) return [];

  const fileContent = await readFile(instructionsFile, "utf-8");
  return fileContent
    .split("\n")
    .map(line => line.trim())
    .filter(line => line.length > 0); // Remove empty lines
}

async function main() {
  const instructions = await loadInstructionsFile(instructionsFile);

  const { browser, context, page } = await launchBrowser(saveHar);
  await page.goto(startUrl);

  while (true) {
    let userInput;
    if (instructions.length > 0) {
      userInput = instructions.shift();
      console.log(`> ${userInput}`);
    } else {
      userInput = await promptUser();
    }

    if (userInput.toLowerCase() === "exit") {
      await context.close();
      await browser.close();
      rl.close();
      break;
    }

    const result = await runTask(page, {
      task: userInput,
      clientConfig,
      maxRounds,
      displayWidth: display_width,
      displayHeight: display_height,
      osName,
      log: console.log,
    });

    if (result.finalAnswer) {
      console.log("[Final Answer]", result.finalAnswer);
    }
  }
}

main();
