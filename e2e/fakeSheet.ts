import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";

type Cell = string | number | boolean | Date;

/** Runs the real google-apps-script/Code.gs against an in-memory stand-in for the Google Sheet. */
export class FakeSheet {
  tabs: Record<string, Cell[][]> = {};
  private script: { doPost: (e: unknown) => { text: string } };

  constructor() {
    const tab = (name: string) => {
      const rows = () => this.tabs[name];
      return {
        getLastRow: () => rows().length,
        getMaxRows: () => 1000,
        insertRowsAfter: () => {},
        getRange: (r: number, c: number, nr = 1, nc = 1) => ({
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => rows()[r - 1 + i]?.[c - 1 + j] ?? "")),
          setValues: (v: Cell[][]) => v.forEach((line, i) => line.forEach((x, j) => ((rows()[r - 1 + i] ??= [])[c - 1 + j] = x))),
          setValue: (x: Cell) => ((rows()[r - 1] ??= [])[c - 1] = x),
        }),
      };
    };
    const context = vm.createContext({
      SpreadsheetApp: {
        getActiveSpreadsheet: () => ({
          getSheetByName: (n: string) => (this.tabs[n] ? tab(n) : null),
          insertSheet: (n: string) => ((this.tabs[n] = []), tab(n)),
        }),
      },
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      ContentService: { MimeType: { JSON: "json" }, createTextOutput: (text: string) => ({ text, setMimeType() { return this; } }) },
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../google-apps-script/Code.gs"), "utf8"), context);
    this.script = context as unknown as typeof this.script;
  }

  post(contents: string) {
    return JSON.parse(this.script.doPost({ postData: { contents } }).text);
  }

  rows(name: "Sessions" | "Trials"): Record<string, Cell>[] {
    const [head, ...body] = this.tabs[name] ?? [[]];
    return body.map((r) => Object.fromEntries(head.map((h, i) => [String(h), r[i]])));
  }
}
