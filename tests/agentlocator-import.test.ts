import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { parseRows, toIsoDate } from "@/lib/import/vcard";
import { readSpreadsheet } from "@/lib/import/archive";
import { cleanSource, stageFor } from "@/app/api/contacts/import/route";

const CSV = [
  "First Name,Last Name,Phone Number,Email,Address,Date Lead Registered,Source,Lead Type,Pipeline,Tags,Lead Description,Notes,Call Notes,Tasks,Date of Birth",
  'Sam,Test,6475550101,SAM@EXAMPLE.COM,"12 Oak St, Barrie, ON L4N 1A1",09/15/2026 12:24 PM,https://search.leofalkovsky.com/,Home Buyer,New Lead,"Barrie, Investor",Wants a bungalow,Called twice,"Left VM",Follow up Friday,03/04/1985',
  "Pat,Sample,,pat@example.com,,01/02/2024,Facebook,Home Seller,Closed,,,,,,",
].join("\n");

describe("AgentLocator export", () => {
  it("reads a zipped csv", () => {
    const rows = readSpreadsheet(zipSync({ "leads.csv": strToU8(CSV) }))!;
    expect(rows).toHaveLength(3);
    const [a, b] = parseRows(rows);
    expect(a).toMatchObject({ name: "Sam Test", email: "sam@example.com", phone: expect.stringContaining("647"), postal: "L4N 1A1", leadType: "Home Buyer", pipeline: "New Lead", tags: ["Barrie", "Investor"], registeredAt: "2026-09-15", birthday: "1985-03-04" });
    expect(a.history).toContain("Wants a bungalow");
    expect(a.history).toContain("Left VM");
    expect(a.notes).toBeUndefined();
    expect(b).toMatchObject({ name: "Pat Sample", pipeline: "Closed", registeredAt: "2024-01-02" });
  });

  it("reads an xlsx", () => {
    const sheet = `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="C2" t="inlineStr"><is><t>lee@example.com</t></is></c></row></sheetData></worksheet>`;
    const shared = `<sst><si><t>First Name</t></si><si><t>Last Name</t></si><si><t>Email</t></si><si><t>Lee &amp; Co</t></si></sst>`;
    const xlsx = zipSync({ "xl/worksheets/sheet1.xml": strToU8(sheet), "xl/sharedStrings.xml": strToU8(shared) });
    const rows = readSpreadsheet(zipSync({ "export.xlsx": xlsx }))!;
    expect(rows).toEqual([["First Name", "Last Name", "Email"], ["Lee & Co", "", "lee@example.com"]]);
  });

  it("maps pipeline and source", () => {
    expect(stageFor("Closed", "Home Buyer")).toBe("Past client");
    expect(stageFor("New Lead", "Rental")).toBe("New lead");
    expect(stageFor("Active", "Home Seller")).toBe("Active seller");
    expect(stageFor("", "", "Sphere")).toBe("Sphere");
    expect(cleanSource("https://search.leofalkovsky.com/")).toBe("search.leofalkovsky.com");
    expect(toIsoDate("12/10/2026 12:12 PM")).toBe("2026-12-10");
  });

  it("keeps plain CSV notes on the contact", () => {
    const [c] = parseRows([["Name", "Email", "Notes"], ["Ann", "ann@example.com", "Met at open house"]]);
    expect(c.notes).toBe("Met at open house");
    expect(c.history).toBeUndefined();
  });
});

import { fieldsToLead } from "@/app/api/facebook/leads/route";
describe("Facebook lead fields", () => {
  it("maps common fields and keeps answers", () => {
    const l = fieldsToLead([
      { name: "full_name", values: ["Jo Lee"] },
      { name: "email", values: ["JO@EXAMPLE.COM"] },
      { name: "phone_number", values: ["+17055550100"] },
      { name: "when_are_you_looking_to_buy?", values: ["0-3 months"] },
    ]);
    expect(l).toMatchObject({ name: "Jo Lee", email: "jo@example.com", phone: "+17055550100" });
    expect(l.message).toContain("0-3 months");
  });
});

describe("BoldTrail statuses", () => {
  it("maps kvCORE statuses", () => {
    expect(stageFor("Client", "Home Buyer", "New lead")).toBe("Sphere");
    expect(stageFor("Active Lead", "Home Buyer")).toBe("Active buyer");
    expect(stageFor("Closed", "")).toBe("Past client");
    expect(stageFor("New Lead", "Rental")).toBe("New lead");
  });
});
