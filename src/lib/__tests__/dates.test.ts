import { describe, expect, it } from "vitest";
import {
  addWorkingDays,
  calendarDaysBetween,
  getDueDate,
  getRiskStatus,
  isNeededByBeforeDue,
  isWorkingDay,
  workingDaysBetween,
} from "@/lib/dates";

const TODAY = "2027-01-11"; // Monday

describe("working-day date calculations", () => {
  it("treats Monday–Friday as working days and ignores Dec 25 / Jan 1 holidays", () => {
    expect(isWorkingDay("2026-12-25")).toBe(true); // Friday (Christmas)
    expect(isWorkingDay("2026-12-26")).toBe(false); // Saturday
    expect(isWorkingDay("2026-12-27")).toBe(false); // Sunday
    expect(isWorkingDay("2027-01-01")).toBe(true); // Friday (New Year's Day)
    expect(isWorkingDay("2027-01-02")).toBe(false); // Saturday
  });

  it("handles Saturday receivedOn (PT-1006: Day 1 is Monday 2027-01-04 -> due 2027-01-15)", () => {
    expect(addWorkingDays("2027-01-02", 1)).toBe("2027-01-04");
    expect(getDueDate("2027-01-02", "POLICE_CERT")).toBe("2027-01-15");
    expect(getRiskStatus("SUBMITTED", "2027-01-15", TODAY)).toBe("ON_TRACK");
  });

  it("computes due dates accurately across Dec 25 and Jan 1 for sample orders", () => {
    expect(getDueDate("2026-12-24", "POLICE_CERT")).toBe("2027-01-07"); // PT-1001
    expect(getDueDate("2026-12-31", "APOSTILLE")).toBe("2027-01-11"); // PT-1002
    expect(getDueDate("2027-01-07", "FINGERPRINT")).toBe("2027-01-12"); // PT-1003
    expect(getDueDate("2027-01-04", "POLICE_CERT")).toBe("2027-01-18"); // PT-1004
    expect(getDueDate("2026-12-21", "APOSTILLE")).toBe("2026-12-30"); // PT-1005
    expect(getDueDate("2027-01-08", "FINGERPRINT")).toBe("2027-01-13"); // PT-1007 / PT-1008
    expect(getDueDate("2026-12-23", "POLICE_CERT")).toBe("2027-01-06"); // PT-1009
    expect(getDueDate("2026-12-30", "APOSTILLE")).toBe("2027-01-08"); // PT-1010
    expect(getDueDate("2027-01-08", "POLICE_CERT")).toBe("2027-01-22"); // PT-1011
    expect(getDueDate("2027-01-05", "FINGERPRINT")).toBe("2027-01-08"); // PT-1012
  });

  it("enforces exact signed workingDaysBetween values including weekends", () => {
    expect(workingDaysBetween("2027-01-11", "2027-01-11")).toBe(0);
    expect(workingDaysBetween("2027-01-11", "2027-01-13")).toBe(2);
    expect(workingDaysBetween("2027-01-08", "2027-01-12")).toBe(2); // Fri -> Mon(1), Tue(2)
    expect(workingDaysBetween("2027-01-08", "2027-01-13")).toBe(3); // Fri -> Mon(1), Tue(2), Wed(3)
    expect(workingDaysBetween("2027-01-12", "2027-01-11")).toBe(-1);
    expect(calendarDaysBetween("2027-01-08", "2027-01-11")).toBe(3);
  });

  it("enforces exact 2-working-day AT_RISK boundary including across a weekend", () => {
    // On Monday 2027-01-11: Jan 11 (0), Jan 12 (1), Jan 13 (2) are AT_RISK; Jan 14 (3) is ON_TRACK
    expect(getRiskStatus("SUBMITTED", "2027-01-08", TODAY)).toBe("LATE");
    expect(getRiskStatus("DOCS_CHECKED", "2027-01-11", TODAY)).toBe("AT_RISK");
    expect(getRiskStatus("RECEIVED", "2027-01-12", TODAY)).toBe("AT_RISK");
    expect(getRiskStatus("RECEIVED", "2027-01-13", TODAY)).toBe("AT_RISK");
    expect(getRiskStatus("RECEIVED", "2027-01-14", TODAY)).toBe("ON_TRACK");

    // Across a weekend from Friday 2027-01-08
    expect(getRiskStatus("RECEIVED", "2027-01-12", "2027-01-08")).toBe("AT_RISK");
    expect(getRiskStatus("RECEIVED", "2027-01-13", "2027-01-08")).toBe("ON_TRACK");
  });

  it("marks DELIVERED orders as COMPLETED even when due date is in the past (PT-1005)", () => {
    expect(getRiskStatus("DELIVERED", "2026-12-30", TODAY)).toBe("COMPLETED");
  });

  it("keeps original SLA risk visible for ON_HOLD orders (PT-1009 is LATE)", () => {
    expect(getRiskStatus("ON_HOLD", "2027-01-06", TODAY)).toBe("LATE");
    expect(getRiskStatus("ON_HOLD", "2027-01-18", TODAY)).toBe("ON_TRACK");
  });

  it("detects neededBy earlier than SLA due date", () => {
    expect(isNeededByBeforeDue("2027-01-12", "2027-01-13")).toBe(true); // PT-1007 / PT-1008
    expect(isNeededByBeforeDue("2027-01-14", "2027-01-22")).toBe(true); // PT-1011
    expect(isNeededByBeforeDue("2027-01-29", "2027-01-15")).toBe(false); // PT-1006
    expect(isNeededByBeforeDue(null, "2027-01-15")).toBe(false);
  });
});
