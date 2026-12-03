import { describe, expect, it } from "vitest";
import { redactDeep, redactText } from "@/lib/redact";

const ctx = { home: "/Users/caleb", user: "caleb", host: "Calebs-MacBook-Air" };

describe("diagnostics redaction", () => {
  it("removes home paths, file names, emails, keys, the user and the computer name", () => {
    const out = redactText(
      'Failed to read "/Users/caleb/Desktop/Week 3 - Mens Rea.pptx" for caleb@example.com on Calebs-MacBook-Air (key 3F2A9C1B-1D2E-4F5A-9B8C-7D6E5F4A3B2C) from 192.168.1.20',
      ctx,
    );
    expect(out).not.toMatch(/caleb/i);
    expect(out).not.toMatch(/Mens Rea/);
    expect(out).not.toMatch(/example\.com/);
    expect(out).not.toMatch(/3F2A9C1B/i);
    expect(out).not.toMatch(/192\.168/);
    expect(out).toContain(".pptx");
  });
  it("keeps the useful parts of an error", () => {
    expect(redactText("ENOENT: no such file or directory, open '/Users/caleb/Library/x.db'", ctx)).toBe("ENOENT: no such file or directory, open '~/<path>.db'");
  });
  it("walks nested objects and arrays", () => {
    const out = redactDeep({ logs: [{ message: "upload of 'Notes.docx' failed" }], n: 3 }, ctx);
    expect(out.logs[0].message).toBe("upload of '<file>.docx' failed");
    expect(out.n).toBe(3);
  });
});
