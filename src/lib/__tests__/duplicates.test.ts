import { describe, expect, it } from "vitest";
import { findDuplicateReferences, isPossibleDuplicate } from "@/lib/duplicates";

describe("duplicate detection", () => {
  it("flags PT-1007 and PT-1008 while keeping both references distinct", () => {
    const map = findDuplicateReferences([
      {
        reference: "PT-1007",
        email: "priya.nair@example.com",
        service: "FINGERPRINT",
        receivedOn: "2027-01-08",
      },
      {
        reference: "PT-1008",
        email: "priya.nair@example.com",
        service: "FINGERPRINT",
        receivedOn: "2027-01-08",
      },
      {
        reference: "PT-1003",
        email: "Mei.Tanaka@Example.com ",
        service: "FINGERPRINT",
        receivedOn: "2027-01-07",
      },
    ]);

    expect(isPossibleDuplicate("PT-1007", map)).toBe(true);
    expect(isPossibleDuplicate("PT-1008", map)).toBe(true);
    expect(map.get("PT-1007")).toEqual(["PT-1008"]);
    expect(map.get("PT-1008")).toEqual(["PT-1007"]);
    expect(isPossibleDuplicate("PT-1003", map)).toBe(false);
  });

  it("matches duplicates regardless of email casing or trailing whitespace", () => {
    const map = findDuplicateReferences([
      {
        reference: "PT-2001",
        email: "Alex.Lee@Example.com ",
        service: "APOSTILLE",
        receivedOn: "2027-01-05",
      },
      {
        reference: "PT-2002",
        email: "alex.lee@example.com",
        service: "APOSTILLE",
        receivedOn: "2027-01-05",
      },
    ]);

    expect(map.get("PT-2001")).toEqual(["PT-2002"]);
    expect(map.get("PT-2002")).toEqual(["PT-2001"]);
  });

  it("does not flag same customer with a different service or receivedOn date", () => {
    const map = findDuplicateReferences([
      {
        reference: "PT-3001",
        email: "same@example.com",
        service: "APOSTILLE",
        receivedOn: "2027-01-05",
      },
      {
        reference: "PT-3002",
        email: "same@example.com",
        service: "POLICE_CERT",
        receivedOn: "2027-01-05",
      },
      {
        reference: "PT-3003",
        email: "same@example.com",
        service: "APOSTILLE",
        receivedOn: "2027-01-06",
      },
    ]);

    expect(map.size).toBe(0);
  });
});
