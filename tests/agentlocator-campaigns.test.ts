import { describe, expect, it } from "vitest";
import { htmlToText, mapTokens, toDrip } from "@/lib/import/agentlocator-campaigns";

const agent = { first: "Leo", last: "Falkovsky", email: "leo@example.com", phone: "705-000-0000", website: "leofalkovsky.com" };
const node = (action: number, order: number, meta: object) => ({ NodeAction: action, CampaignTreeOrderNumber: order, NodeCampaignTreeBranchNumber: 0, NodeMetaData: JSON.stringify(meta) });

describe("AgentLocator campaigns", () => {
  it("turns email HTML into readable text", () => {
    expect(htmlToText('<p>Hey there, [FirstName]!</p><p>Read <a href="https://x.com/a">this guide</a>&nbsp;now.<br>Thanks</p>')).toBe("Hey there, [FirstName]!\n\nRead this guide (https://x.com/a) now.\nThanks");
  });
  it("maps merge fields", () => {
    expect(mapTokens("Hi [FirstName], homes in [MostViewedCity]. [AgentFirstName] [AgentLastName]\n[Signature]", agent)).toBe("Hi {first}, homes in {city}. Leo Falkovsky\n{agent}");
  });
  it("adds up waits into days and keeps step order", () => {
    const d = toDrip(
      {
        CampaignId: 1,
        CampaignName: "Rental  Campaign",
        AutoAssignmentConfigurationId: 9,
        CampaignNodes: [
          node(4, 2, { Content: "Text [FirstName]", WaitNumber: 2, WaitPeriod: "d" }),
          node(0, 0, {}),
          node(1, 1, { Content: "<p>Hello</p>", Subject: "Welcome [FirstName]", WaitNumber: 5, WaitPeriod: "mm" }),
          node(1, 3, { Content: "<p>Week</p>", Subject: "Later", WaitNumber: 1, WaitPeriod: "w" }),
          node(5, 4, { Title: "Call them", WaitNumber: 1, WaitPeriod: "d" }),
        ],
      },
      agent,
    );
    expect(d.name).toBe("Rental Campaign");
    expect(d.autoKind).toBe("renter");
    expect(d.steps.map((s) => [s.day, s.channel])).toEqual([[0, "email"], [2, "text"], [9, "email"], [10, "call"]]);
    expect(d.steps[0].subject).toBe("Welcome {first}");
  });
});
