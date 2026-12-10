import { z } from "zod";

const id = z.string().min(1).max(40);
const url = z.string().max(1000).refine((u) => u === "" || /^(https?:|mailto:|tel:)/i.test(u), "Links must start with https://, mailto: or tel:");

export const Block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("header"), id, showPhoto: z.boolean() }),
  z.object({ type: z.literal("heading"), id, text: z.string().max(200) }),
  z.object({ type: z.literal("text"), id, text: z.string().max(5000) }),
  z.object({ type: z.literal("image"), id, url, alt: z.string().max(200), link: url.optional() }),
  z.object({ type: z.literal("button"), id, label: z.string().max(60), url }),
  z.object({ type: z.literal("listing"), id, listingId: z.string().max(80), note: z.string().max(500).optional() }),
  z.object({ type: z.literal("stats"), id, items: z.array(z.object({ label: z.string().max(40), value: z.string().max(20) })).max(3) }),
  z.object({ type: z.literal("divider"), id }),
]);

export const EmailDesignInput = z.object({
  name: z.string().trim().min(1).max(120),
  subject: z.string().max(200),
  preheader: z.string().max(200),
  blocks: z.array(Block).max(40),
});
