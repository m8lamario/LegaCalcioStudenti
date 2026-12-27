import { describe, expect, it } from "vitest";
import { windowAssignmentLabel, windowsForAssignment } from "./window-options";

const days = [
  { id: "day-a1", competitionId: "cup-a", number: 1, label: "Giornata 1" },
  { id: "day-a2", competitionId: "cup-a", number: 2, label: "Giornata 2" },
  { id: "day-b1", competitionId: "cup-b", number: 1, label: "Girone B1" },
];

const windows = [
  { id: "w-a1", matchdayId: "day-a1", venueId: "v1", date: "2027-04-04", status: "scheduled" },
  { id: "w-a1-draft", matchdayId: "day-a1", venueId: "v1", date: "2027-04-05", status: "draft" },
  { id: "w-a2", matchdayId: "day-a2", venueId: "v2", date: "2027-04-11", status: "open" },
  { id: "w-a2-cancelled", matchdayId: "day-a2", venueId: "v2", date: "2027-04-12", status: "cancelled" },
  { id: "w-b1", matchdayId: "day-b1", venueId: "v3", date: "2027-05-01", status: "scheduled" },
];

describe("menu finestre di assegnazione", () => {
  it("keeps only windows of the same cup and drops cancelled ones", () => {
    const options = windowsForAssignment({
      windows,
      matchdays: days,
      competitionId: "cup-a",
    });
    expect(options.map((window) => window.id)).toEqual(["w-a1", "w-a1-draft", "w-a2"]);
  });

  it("labels a window with matchday, venue and date", () => {
    expect(
      windowAssignmentLabel({
        matchdayLabel: "Giornata 1",
        matchdayNumber: 1,
        venueName: "Campo Nord",
        date: "2027-04-04",
      }),
    ).toBe("Giornata 1 (#1) · Campo Nord · 2027-04-04");
  });

  it("adds the cup name when the form is not bound to one competition", () => {
    const options = windowsForAssignment({ windows, matchdays: days });
    expect(options.map((window) => window.id)).toEqual(["w-a1", "w-a1-draft", "w-a2", "w-b1"]);
    expect(
      windowAssignmentLabel({
        competitionName: "Coppa B",
        matchdayLabel: "Girone B1",
        matchdayNumber: 1,
        venueName: "Campo Sud",
        date: "2027-05-01",
      }),
    ).toBe("Coppa B · Girone B1 (#1) · Campo Sud · 2027-05-01");
  });
});
