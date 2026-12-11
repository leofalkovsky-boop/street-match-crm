import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { alertLeo, deliver } from "@/lib/channels";
import { openingMessage, systemPrompt } from "./prompt";
import { draftProblem, fitSms, handoffReason, isOptOut, notifyReason, quietHoursDelay, scoreFromTimeline } from "./rules";
import { demoReply } from "./demo";
import type { Channel, Contact, Conversation, LeadScore, Message, MortgageInfo, Qualification, Settings } from "@/lib/types";
import { todayToronto } from "@/lib/dates";

export const CHAT_MODEL = process.env.ASSISTANT_MODEL || "claude-sonnet-5-5";

const HOLDING = (s: Settings, reason?: string) => {
  const first = s.agentName.split(" ")[0];
  if (reason === "Wants a showing") return `${first} would be happy to show you some homes! I've passed this to him and he'll reach out personally, shortly, to set up a time.`;
  if (reason === "Wants a valuation or to list") return `${first} would be glad to put together a value for your home. I've passed this to him and he'll be in touch personally, shortly.`;
  if (reason === "Asked for Leo or a call") return `Of course! I've let ${first} know and he'll call you personally, shortly.`;
  return `Good question. I've passed this to ${first} and he'll reach out to you personally, shortly.`;
};

/* ------------------------------------------------------------------ */
/* Sending                                                             */
/* ------------------------------------------------------------------ */

async function send(
  conv: Conversation,
  contact: Contact,
  body: string,
  author: Message["author"],
  extra: Partial<Message> = {},
): Promise<Message> {
  const store = getStore();
  const s = await store.getSettings();
  const text = conv.channel === "sms" ? fitSms(body) : body.trim();
  const base: Message = {
    id: newId(),
    conversationId: conv.id,
    direction: "out",
    author,
    channel: conv.channel,
    body: text,
    status: "queued",
    createdAt: nowIso(),
    ...extra,
  };

  // CASL: nothing goes to someone who has opted out (except the one confirmation, sent with author "system").
  if (contact.unsubscribedAt && author !== "system") {
    return store.insert("messages", { ...base, status: "blocked", statusNote: "Contact has opted out" });
  }
  // Quiet hours for automatic texts.
  if (conv.channel === "sms" && author === "ai") {
    const later = quietHoursDelay(new Date(), s.timezone);
    if (later) return store.insert("messages", { ...base, status: "queued", scheduledFor: later.toISOString(), statusNote: "Quiet hours: will send at 9 am" });
  }
  const result = await deliver(conv.channel, contact, text, s);
  const msg = await store.insert("messages", { ...base, status: result.status, statusNote: result.note });
  await store.update("conversations", conv.id, { updatedAt: nowIso() });
  if (result.status === "sent" || result.status === "simulated") {
    await store.update("contacts", contact.id, { lastContactedAt: nowIso() });
  }
  return msg;
}

/** Send queued texts whose quiet-hours delay has passed. Run from the scheduler every few minutes. */
export async function flushQueued() {
  const store = getStore();
  const s = await store.getSettings();
  const due = (await store.list("messages", { status: "queued" })).filter(
    (m) => m.scheduledFor && new Date(m.scheduledFor) <= new Date(),
  );
  for (const m of due) {
    const conv = await store.get("conversations", m.conversationId);
    const contact = conv && (await store.get("contacts", conv.contactId));
    if (!conv || !contact) continue;
    if (contact.unsubscribedAt || conv.aiStatus !== "active") {
      await store.update("messages", m.id, { status: "blocked", statusNote: "Cancelled: opted out or AI paused" });
      continue;
    }
    const r = await deliver(conv.channel, contact, m.body, s);
    await store.update("messages", m.id, { status: r.status, statusNote: r.note });
  }
  return due.length;
}

/* ------------------------------------------------------------------ */
/* Handoff                                                             */
/* ------------------------------------------------------------------ */

export async function handOff(conv: Conversation, contact: Contact, reason: string, summary?: string) {
  const store = getStore();
  const s = await store.getSettings();
  await store.update("conversations", conv.id, { aiStatus: "handed_off", handoffReason: reason, handoffAt: nowIso() });
  const q = contact.qualification ?? {};
  const bits = [q.intent, q.timeline, q.areas, q.priceRange].filter(Boolean).join(" · ");
  const base = process.env.APP_URL ? `${process.env.APP_URL}/inbox/${conv.id}` : "";
  const alert = `🔔 ${contact.name || "A lead"} (${contact.score}) needs you: ${reason}.${bits ? " " + bits + "." : ""}${summary ? " " + summary : ""} ${contact.phone ?? contact.email ?? ""} ${base}`.trim();
  const r = await alertLeo(s, alert);
  await store.insert("messages", {
    id: newId(),
    conversationId: conv.id,
    direction: "out",
    author: "system",
    channel: conv.channel,
    body: `Handed to ${s.agentName}: ${reason}`,
    status: r.status,
    statusNote: `Alert to ${s.agentName}: ${r.note ?? r.status}`,
    createdAt: nowIso(),
  });
}

/* ------------------------------------------------------------------ */
/* Starting and continuing conversations                               */
/* ------------------------------------------------------------------ */

/** Open a conversation with a new lead and send the first message. */
export async function startConversation(contact: Contact, channel: Channel, context?: string, chatSessionId?: string) {
  const store = getStore();
  const s = await store.getSettings();
  const conv = await store.insert("conversations", {
    id: newId(),
    contactId: contact.id,
    channel,
    aiStatus: s.assistantEnabled ? "active" : "off",
    followUpsSent: 0,
    chatSessionId,
    lastAsked: "intent",
    createdAt: nowIso(),
    updatedAt: nowIso(),
  });
  if (s.assistantEnabled) await send(conv, contact, openingMessage(s, contact, channel, context), "ai", { model: "template" });
  return conv;
}

/** Record a message from the lead and, if the AI is active, reply. */
export async function receive(conversationId: string, text: string) {
  const store = getStore();
  const conv = await store.get("conversations", conversationId);
  if (!conv) throw new Error("Conversation not found");
  const contact = await store.get("contacts", conv.contactId);
  if (!contact) throw new Error("Contact not found");

  await store.insert("messages", {
    id: newId(),
    conversationId: conv.id,
    direction: "in",
    author: "lead",
    channel: conv.channel,
    body: text,
    status: "received",
    createdAt: nowIso(),
  });
  await store.update("conversations", conv.id, { updatedAt: nowIso(), followUpsSent: 0, nextFollowUpAt: undefined });
  return respond(conv.id, text);
}

async function respond(conversationId: string, text: string): Promise<Message | null> {
  const store = getStore();
  const s = await store.getSettings();
  let conv = (await store.get("conversations", conversationId))!;
  let contact = (await store.get("contacts", conv.contactId))!;

  // 1. Opt-out always wins, even if the AI is paused.
  if (isOptOut(text)) {
    await store.update("contacts", contact.id, { unsubscribedAt: nowIso(), consentSms: "none", consentEmail: "none" });
    await store.update("conversations", conv.id, { aiStatus: "off" });
    contact = (await store.get("contacts", contact.id))!;
    return send(conv, contact, `You're unsubscribed and won't get more messages from ${s.agentName}'s office. Reply START anytime to reconnect.`, "system");
  }

  if (!s.assistantEnabled || contact.unsubscribedAt) return null;

  // Handed to Leo but he hasn't picked it up yet: never leave the lead talking to silence.
  // Acknowledge, pass the new message to Leo, and don't qualify further. (If Leo took over, stay quiet.)
  if (conv.aiStatus === "handed_off") return acknowledgeWhileWaiting(conv, contact, text, s);
  if (conv.aiStatus !== "active") return null;

  // 2. Code-level handoff triggers.
  const reason = handoffReason(text);
  if (reason) {
    if (/showing|valuation|offer/i.test(reason)) contact = await store.update("contacts", contact.id, { score: "hot" });
    const msg = await send(conv, contact, HOLDING(s, reason), "ai", { model: "rule", toolsUsed: ["handoff_to_leo"] });
    await handOff(conv, contact, reason);
    return msg;
  }

  // 3. Topics Leo should hear about without stopping the conversation (e.g. needs a mortgage).
  const note = notifyReason(text);
  let notice: string | undefined;
  if (note === "Needs a mortgage" && contact.qualification?.needsMortgage) {
    notice = `Absolutely, ${s.agentName.split(" ")[0]} will take care of the mortgage side too.`;
  } else if (note === "Needs a mortgage") {
    contact = await store.update("contacts", contact.id, { qualification: { ...contact.qualification, needsMortgage: "yes" } });
    notice = `Yes, ${s.agentName.split(" ")[0]} can help with that! He's also a licensed mortgage broker, so he can look after your home search and your mortgage together. I've let him know.`;
    await alertLeo(s, `💰 ${contact.name || "A lead"} also needs a mortgage. ${contact.phone ?? contact.email ?? ""} ${process.env.APP_URL ? `${process.env.APP_URL}/inbox/${conv.id}` : ""}`.trim());
  }

  // 4. A reply to Leo's own check-in, with no working AI, goes straight back to him.
  const outreachFallback = async () => {
    const first = s.agentName.split(" ")[0];
    const msg = await send(conv, contact, `Thanks for getting back to us! I've passed your message to ${first} and he'll reply personally, shortly.`, "ai", { model: "rule" });
    await handOff(conv, contact, "Replied to your check-in", text.slice(0, 140));
    return msg;
  };
  if (!process.env.ANTHROPIC_API_KEY && contact.qualification?._outreach) return outreachFallback();

  // 5. Ask the model (or the demo script).
  const history = (await store.list("messages", { conversationId: conv.id }))
    .filter((m) => m.author !== "system" && m.status !== "blocked")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  // If the AI service fails (bad key, outage), fall back to the scripted assistant so the lead still gets a reply.
  let out: Awaited<ReturnType<typeof claudeTurn>> | ReturnType<typeof demoReply>;
  try {
    out = process.env.ANTHROPIC_API_KEY ? await claudeTurn(s, contact, conv, history) : demoReply(s, contact, conv, text);
  } catch (err) {
    console.error("[assistant] AI reply failed, using scripted reply:", err);
    if (contact.qualification?._outreach) return outreachFallback();
    out = demoReply(s, contact, conv, text);
  }

  if (out.profile && Object.keys(out.profile).length) {
    const qualification = { ...contact.qualification, ...out.profile };
    const score = out.score ?? (qualification.timeline ? scoreFromTimeline(qualification.timeline) : contact.score);
    contact = await store.update("contacts", contact.id, { qualification, score: score === "unknown" ? contact.score : score });
  } else if (out.score) {
    contact = await store.update("contacts", contact.id, { score: out.score });
  }
  if ("mortgage" in out && out.mortgage && Object.keys(out.mortgage).length) {
    const note = `[From ${s.assistantName}'s chat ${todayToronto()}]`;
    const prev = contact.mortgage ?? {};
    contact = await store.update("contacts", contact.id, {
      mortgage: { ...prev, ...out.mortgage, notes: [prev.notes, note].filter(Boolean).join("\n"), updatedAt: nowIso() },
    });
  }
  if (out.lastAsked !== undefined) conv = await store.update("conversations", conv.id, { lastAsked: out.lastAsked });

  if (out.optOut) return respond(conv.id, "STOP");
  if (notice && out.model === "demo") out.reply = `${notice} ${out.reply}`;

  // 5. Check the draft before sending.
  const problem = draftProblem(out.reply);
  if (problem) {
    const msg = await send(conv, contact, HOLDING(s), "ai", { model: out.model, toolsUsed: out.tools, statusNote: `Draft held back: ${problem}` });
    await handOff(conv, contact, problem, `Blocked draft: "${out.reply.slice(0, 140)}"`);
    return msg;
  }

  const msg = await send(conv, contact, out.reply, "ai", { model: out.model, toolsUsed: out.tools });
  if (out.handoff) await handOff(conv, contact, out.handoff.reason, out.handoff.summary);
  return msg;
}

const WAITING_REPLIES = (s: Settings) => {
  const first = s.agentName.split(" ")[0];
  return [
    `Thanks! I've added that to your file for ${first}. He'll be in touch personally, shortly.`,
    `Got it, I've passed that along to ${first} too. Anything else you'd like him to know before he reaches out?`,
    `I'm still here! ${first} has all your messages and will reach out as soon as he's free.`,
  ];
};

async function acknowledgeWhileWaiting(conv: Conversation, contact: Contact, text: string, s: Settings) {
  const store = getStore();
  const msgs = (await store.list("messages", { conversationId: conv.id })).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const acks = msgs.filter((m) => m.model === "waiting");
  const checkingIn = /\b(still there|anyone there|hello|you there|are you there)\b|^\s*\?+\s*$/i.test(text);
  const reply = WAITING_REPLIES(s)[checkingIn ? 2 : acks.length % 2];
  const msg = await send(conv, contact, reply, "ai", { model: "waiting" });

  // Pass the new message on, but don't ping Leo more than once every 10 minutes per conversation.
  const lastAlert = msgs.filter((m) => m.author === "system").at(-1);
  if (!lastAlert || Date.now() - new Date(lastAlert.createdAt).getTime() > 10 * 60_000) {
    const r = await alertLeo(s, `${contact.name || "A lead"} is waiting for you and wrote: "${text.slice(0, 160)}" ${process.env.APP_URL ? `${process.env.APP_URL}/inbox/${conv.id}` : ""}`.trim());
    await store.insert("messages", {
      id: newId(),
      conversationId: conv.id,
      direction: "out",
      author: "system",
      channel: conv.channel,
      body: `Reminded ${s.agentName}: lead is waiting`,
      status: r.status,
      statusNote: r.note,
      createdAt: nowIso(),
    });
  }
  return msg;
}

/* ------------------------------------------------------------------ */
/* Claude                                                              */
/* ------------------------------------------------------------------ */

export interface TurnResult {
  reply: string;
  profile?: Partial<Qualification>;
  mortgage?: Partial<MortgageInfo>;
  score?: LeadScore;
  handoff?: { reason: string; summary?: string };
  optOut?: boolean;
  lastAsked?: string;
  model: string;
  tools: string[];
}

const TOOLS: Anthropic.Tool[] = [
  {
    name: "update_lead_profile",
    description: "Save what you've learned about the lead. Only include fields you learned in this conversation.",
    input_schema: {
      type: "object",
      properties: {
        intent: { type: "string", enum: ["buy", "sell", "both", "browsing"] },
        timeline: { type: "string" },
        areas: { type: "string" },
        priceRange: { type: "string" },
        bedrooms: { type: "string" },
        mustHaves: { type: "string" },
        preApproved: { type: "string", enum: ["yes", "no", "in progress"] },
        homeToSell: { type: "string", enum: ["yes", "no"] },
        bestContact: { type: "string" },
      },
    },
  },
  {
    name: "set_lead_score",
    description: "hot = within 3 months or wants a showing/valuation; warm = 3-12 months; nurture = 12+ months or browsing.",
    input_schema: { type: "object", properties: { score: { type: "string", enum: ["hot", "warm", "nurture"] } }, required: ["score"] },
  },
  {
    name: "search_listings",
    description: "Find active listings in the CRM. Only describe listings returned by this tool.",
    input_schema: {
      type: "object",
      properties: {
        city: { type: "string" },
        maxPrice: { type: "number" },
        minPrice: { type: "number" },
        minBeds: { type: "number" },
      },
    },
  },
  {
    name: "handoff_to_leo",
    description: "Pause yourself and alert Leo to take over this conversation personally.",
    input_schema: {
      type: "object",
      properties: { reason: { type: "string" }, summary: { type: "string", description: "One line for Leo" } },
      required: ["reason"],
    },
  },
  { name: "opt_out", description: "The lead asked to stop receiving messages.", input_schema: { type: "object", properties: {} } },
  {
    name: "update_mortgage",
    description: "Save details of the contact's current mortgage that they told you. Only include what they said. Dates as YYYY-MM-DD (use the 1st of the month if they only give a month).",
    input_schema: {
      type: "object",
      properties: {
        lender: { type: "string" },
        rateType: { type: "string", enum: ["fixed", "variable", "adjustable", "heloc"] },
        rate: { type: "number", description: "Interest rate in %, e.g. 4.29" },
        primeOffset: { type: "number", description: "For variable: discount off prime in %, e.g. -0.9" },
        maturityDate: { type: "string" },
        balance: { type: "number", description: "Current balance in dollars" },
      },
    },
  },
];

async function claudeTurn(s: Settings, contact: Contact, conv: Conversation, history: Message[]): Promise<TurnResult> {
  const client = new Anthropic();
  const result: TurnResult = { reply: "", model: CHAT_MODEL, tools: [] };
  const messages: Anthropic.MessageParam[] = [];
  for (const m of history) {
    const role = m.direction === "in" ? "user" : "assistant";
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content = `${last.content as string}\n\n${m.body}`;
    else messages.push({ role, content: m.body });
  }
  // The API expects the conversation to start with the user; the opening message is ours.
  if (messages[0]?.role === "assistant")
    messages.unshift({ role: "user", content: contact.qualification?._outreach ? `(${s.agentName} reached out first.)` : "(The lead filled in a form on the website.)" });

  for (let i = 0; i < 4; i++) {
    const res = await client.messages.create({
      model: CHAT_MODEL,
      max_tokens: 600,
      system: systemPrompt(s, contact, conv.channel),
      tools: TOOLS,
      messages,
    });
    const toolUses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const text = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!toolUses.length) {
      result.reply = text;
      break;
    }
    messages.push({ role: "assistant", content: res.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const t of toolUses) {
      result.tools.push(t.name);
      const input = t.input as Record<string, unknown>;
      let output = "ok";
      if (t.name === "update_lead_profile") result.profile = { ...result.profile, ...(input as Partial<Qualification>) };
      else if (t.name === "set_lead_score") result.score = input.score as LeadScore;
      else if (t.name === "handoff_to_leo") result.handoff = { reason: String(input.reason), summary: input.summary ? String(input.summary) : undefined };
      else if (t.name === "opt_out") result.optOut = true;
      else if (t.name === "update_mortgage") result.mortgage = { ...result.mortgage, ...cleanMortgage(input) };
      else if (t.name === "search_listings") output = JSON.stringify(await searchListings(input));
      results.push({ type: "tool_result", tool_use_id: t.id, content: output });
    }
    messages.push({ role: "user", content: results });
    if (result.optOut) break;
  }
  if (!result.reply) result.reply = result.handoff ? HOLDING(s) : "Thanks! Could you tell me a bit more about what you're looking for?";
  return result;
}

async function searchListings(q: Record<string, unknown>) {
  const all = await getStore().list("listings", { status: "active" });
  return all
    .filter((l) => !q.city || (l.city ?? l.address).toLowerCase().includes(String(q.city).toLowerCase()))
    .filter((l) => !q.maxPrice || (l.price ?? 0) <= Number(q.maxPrice))
    .filter((l) => !q.minPrice || (l.price ?? 0) >= Number(q.minPrice))
    .filter((l) => !q.minBeds || (l.beds ?? 0) >= Number(q.minBeds))
    .slice(0, 5)
    .map((l) => ({ address: l.address, city: l.city, price: l.price, beds: l.beds, baths: l.baths, url: l.url }));
}

/** Keep only sensible mortgage values from the model. */
function cleanMortgage(i: Record<string, unknown>): Partial<MortgageInfo> {
  const out: Partial<MortgageInfo> = {};
  if (typeof i.lender === "string" && i.lender.trim()) out.lender = i.lender.trim().slice(0, 80);
  if (typeof i.rateType === "string" && ["fixed", "variable", "adjustable", "heloc"].includes(i.rateType)) out.rateType = i.rateType as MortgageInfo["rateType"];
  if (typeof i.rate === "number" && i.rate > 0 && i.rate < 25) out.rate = Math.round(i.rate * 1000) / 1000;
  if (typeof i.primeOffset === "number" && Math.abs(i.primeOffset) < 5) out.primeOffset = Math.round(i.primeOffset * 1000) / 1000;
  if (typeof i.maturityDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(i.maturityDate)) out.maturityDate = i.maturityDate;
  if (typeof i.balance === "number" && i.balance > 1000 && i.balance < 50_000_000) out.balance = Math.round(i.balance);
  return out;
}
