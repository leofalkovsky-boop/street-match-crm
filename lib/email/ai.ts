import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export interface EmailDraft {
  subject: string;
  preheader: string;
  heading: string;
  body: string;
  buttonLabel?: string;
}

/** Claude drafts the words for a designed email from a one-line brief. Leo edits before sending. */
export async function draftEmail(brief: string, agentName: string, brokerage: string): Promise<EmailDraft> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Connect your Anthropic API key to use “Write it for me”.");
  const client = new Anthropic();
  const res = await client.messages.create({
    model: process.env.ASSISTANT_MODEL || "claude-sonnet-5-5",
    max_tokens: 900,
    tools: [
      {
        name: "email",
        description: "The email's words.",
        input_schema: {
          type: "object",
          properties: {
            subject: { type: "string", description: "Under 60 characters" },
            preheader: { type: "string", description: "Under 90 characters, complements the subject" },
            heading: { type: "string" },
            body: { type: "string", description: "Starts 'Hi {first},'. Short paragraphs separated by blank lines. Under 160 words." },
            buttonLabel: { type: "string" },
          },
          required: ["subject", "preheader", "heading", "body"],
        },
      },
    ],
    tool_choice: { type: "tool", name: "email" },
    system: `You write marketing emails for ${agentName}, a REALTOR® with ${brokerage} in Barrie and Simcoe County, Ontario, who is also a licensed mortgage broker. Warm, plain Canadian English, no hype, no emojis. Never invent statistics, prices or listings: where a figure is needed, write a placeholder in square brackets like [average price]. No promises about values, rates or approvals. Never describe neighbourhoods by safety, demographics or "kind of people". Use {first} for the reader's first name.`,
    messages: [{ role: "user", content: brief.slice(0, 1000) }],
  });
  const tool = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
  if (!tool) throw new Error("Couldn't draft that; try rewording the brief.");
  return tool.input as EmailDraft;
}
