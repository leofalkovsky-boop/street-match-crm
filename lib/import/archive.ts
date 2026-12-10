/**
 * Opens what CRMs hand out as exports: a .zip holding a .csv or .xlsx, a bare .xlsx, or a .csv.
 * Runs in the browser so the file never has to be uploaded whole.
 */
import { unzipSync, strFromU8 } from "fflate";
import { parseCsvRows } from "./vcard";

const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;

/** Reads the first worksheet of an .xlsx (itself a zip of XML files). */
export function readXlsx(files: Record<string, Uint8Array>): string[][] {
  const xml = (name: string) => (files[name] ? strFromU8(files[name]) : "");
  const decode = (t: string) =>
    t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");
  const shared: string[] = [];
  for (const si of xml("xl/sharedStrings.xml").match(/<si>[\s\S]*?<\/si>/g) ?? []) {
    shared.push(decode((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, "")).join("")));
  }
  const sheetName = Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  const rows: string[][] = [];
  const colIndex = (ref: string) => [...ref.replace(/\d+/g, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  for (const row of xml(sheetName).match(/<row[\s\S]*?<\/row>/g) ?? []) {
    const out: string[] = [];
    for (const c of row.match(/<c\b[^>]*(?:\/>|>[\s\S]*?<\/c>)/g) ?? []) {
      const ref = c.match(/\br="([A-Z]+\d+)"/)?.[1];
      const type = c.match(/\bt="(\w+)"/)?.[1];
      const v = c.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const inline = c.match(/<is>([\s\S]*?)<\/is>/)?.[1];
      let text = "";
      if (type === "s" && v != null) text = shared[+v] ?? "";
      else if (inline) text = decode(inline.replace(/<[^>]+>/g, ""));
      else if (v != null) text = decode(v);
      out[ref ? colIndex(ref) : out.length] = text;
    }
    rows.push(Array.from(out, (x) => x ?? ""));
  }
  return rows.filter((r) => r.some((v) => v.trim()));
}

/** Returns the rows of the spreadsheet inside, or null if the bytes aren't a spreadsheet/zip. */
export function readSpreadsheet(bytes: Uint8Array): string[][] | null {
  if (!isZip(bytes)) return null;
  const files = unzipSync(bytes);
  if (Object.keys(files).some((n) => n.startsWith("xl/"))) return readXlsx(files);
  const sheets = Object.keys(files).filter((n) => /\.(csv|xlsx)$/i.test(n) && !n.startsWith("__MACOSX"));
  // A full data export (LinkedIn) holds many files: pick the contacts one, else the biggest.
  const inner =
    sheets.find((n) => /(^|\/)connections\.csv$/i.test(n)) ??
    sheets.find((n) => /contact|lead|export/i.test(n.split("/").pop() ?? "")) ??
    sheets.sort((a, b) => files[b].length - files[a].length)[0];
  if (!inner) throw new Error("That zip has no .csv or .xlsx inside.");
  if (/\.csv$/i.test(inner)) return parseCsvRows(strFromU8(files[inner]).replace(/^﻿/, ""));
  return readXlsx(unzipSync(files[inner]));
}
