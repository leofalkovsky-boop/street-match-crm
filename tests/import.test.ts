import { describe, expect, it } from "vitest";
import { parseCsv, parseVcf, summarize } from "@/lib/import/vcard";

const VCF = [
  "BEGIN:VCARD", "VERSION:3.0", "PRODID:-//Apple Inc.//macOS//EN", "N:Chen;Sarah;;;", "FN:Sarah Chen",
  "item1.TEL;type=CELL;type=VOICE;type=pref:(705) 555-0101", "EMAIL;type=INTERNET;type=HOME;type=pref:Sarah@Example.com",
  "item2.ADR;type=HOME;type=pref:;;12 Sample Cres;Barrie;ON;L4N 1A1;Canada", "item2.X-ABADR:ca",
  "ADR;type=WORK:;;1 Office Rd;Toronto;ON;M5V 1A1;Canada", "BDAY:1985-04-12",
  "NOTE:Met at open house\\, loves the lake\\nCall in spring",
  "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQAAAQABAAD==", " AAAAABBBB==", "END:VCARD",
  "BEGIN:VCARD", "VERSION:3.0", "N:;;;;", "FN:", "ORG:Acme Plumbing;", "ADR;type=WORK:;;5 Trade St;Barrie;ON;;", "END:VCARD",
  "BEGIN:VCARD", "VERSION:3.0", "N:Okafor;Daniel;;;", "FN:Daniel Okafor", "TEL;type=HOME:705.555.0102",
  "item1.ADR:;;48 Sample Dr;Barrie;ON;L4N2B2;Canada", "item1.X-ABLabel:_$!<Home>!$_", "END:VCARD",
  "BEGIN:VCARD", "VERSION:3.0", "FN:Sarah C", "TEL:+1 705 555 0101", "END:VCARD",
  "BEGIN:VCARD", "VERSION:3.0", "FN:No Info", "END:VCARD",
  "BEGIN:VCARD", "VERSION:2.1", "FN;ENCODING=QUOTED-PRINTABLE:Jos=C3=A9 =", "Garc=C3=ADa", "EMAIL:jose@example.com", "END:VCARD",
].join("\r\n");

describe("vCard import", () => {
  const all = parseVcf(VCF);
  it("reads every card, including ones after photo data that ends in '='", () => {
    expect(all).toHaveLength(6);
  });
  it("picks the mobile phone, home email and home address", () => {
    expect(all[0]).toMatchObject({
      name: "Sarah Chen", phone: "(705) 555-0101", email: "sarah@example.com",
      address: "12 Sample Cres, Barrie, ON", postal: "L4N 1A1", addressType: "home", birthday: "1985-04-12",
    });
    expect(all[0].notes).toBe("Met at open house, loves the lake\nCall in spring");
  });
  it("uses the Apple label to spot a home address and normalises postal codes", () => {
    expect(all[2]).toMatchObject({ name: "Daniel Okafor", postal: "L4N 2B2", addressType: "home" });
  });
  it("decodes quoted-printable names", () => {
    expect(all[5].name).toBe("José García");
  });
  it("drops empty, nameless and duplicate cards", () => {
    const s = summarize(all);
    expect(s.usable.map((c) => c.name)).toEqual(["Sarah Chen", "Daniel Okafor", "José García"]);
    expect(s.skipped).toEqual({ noName: 0, noContactInfo: 1, businessOnly: 1 });
  });
});

describe("CSV import", () => {
  it("matches common column names", () => {
    const rows = parseCsv('﻿First Name,Last Name,E-mail Address,Mobile Phone,Home Street,Home City,Home Postal Code\r\nPriya,Nair,priya@example.com,705-555-0103,"15 Sample Lane",Innisfil,l9s 1a1\r\n');
    expect(rows[0]).toMatchObject({ name: "Priya Nair", email: "priya@example.com", phone: "705-555-0103", address: "15 Sample Lane, Innisfil", postal: "L9S 1A1" });
  });
});
