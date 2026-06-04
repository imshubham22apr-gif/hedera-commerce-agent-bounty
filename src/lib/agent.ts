import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { HederaLangchainToolkit } from "@hashgraph/hedera-agent-kit-langchain";
import { allCorePlugins } from "@hashgraph/hedera-agent-kit/plugins";
import { AgentMode } from "@hashgraph/hedera-agent-kit";
import { getHederaClient } from "./hedera";
import * as dotenv from "dotenv";

dotenv.config();

let agentKitToolkit: HederaLangchainToolkit | null = null;

/**
 * Initializes and caches the Hedera Agent Kit LangChain Toolkit.
 */
export function getAgentKitToolkit(): HederaLangchainToolkit {
  if (agentKitToolkit) return agentKitToolkit;

  const client = getHederaClient();

  agentKitToolkit = new HederaLangchainToolkit({
    client,
    configuration: {
      plugins: allCorePlugins,
      context: { mode: AgentMode.AUTONOMOUS },
    },
  });

  return agentKitToolkit;
}

/**
 * Executes a task using the Google Gemini model and Hedera tools.
 */
export async function executeAgentTask(taskType: string, prompt: string): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY in environment variables. Please check your .env.local file.");
  }

  // 1. Initialize the model
  const model = new ChatGoogleGenerativeAI({
    apiKey,
    model: "gemini-2.5-flash",
    temperature: 0.2,
  });

  // 2. Fetch Hedera tools from the Agent Kit
  const toolkit = getAgentKitToolkit();
  const tools = toolkit.getTools();

  // 3. Bind tools to the model
  const modelWithTools = model.bindTools(tools);

  // 4. Formulate the system instruction based on the service selected
  let systemPrompt = "";
  if (taskType === "code_refactor") {
    systemPrompt = "You are a professional software engineer. Refactor or translate the following code block for efficiency, clarity, and safety. Return clean code formatted nicely in markdown.";
  } else if (taskType === "travel_planner") {
    systemPrompt = "You are a local travel expert. Generate a personalized, highly details-focused travel itinerary based on the user's destination, days, and interests.";
  } else if (taskType === "smart_summarizer") {
    systemPrompt = "You are a professional editor. Summarize the text or prompt provided below. Highlight the key points, actions, and main takeaways.";
  } else {
    systemPrompt = "You are an intelligent assistant with access to Hedera blockchain tools.";
  }

  // Combine system instruction with user prompt
  const fullPrompt = `${systemPrompt}\n\nUser Input:\n${prompt}`;

  console.log(`Executing Agent Task: ${taskType} with Gemini...`);

  // Call Gemini directly
  const response = await model.invoke(fullPrompt);

  return typeof response.content === "string" ? response.content : JSON.stringify(response.content);
}
