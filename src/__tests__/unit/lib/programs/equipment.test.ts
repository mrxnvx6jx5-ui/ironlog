import { describe, expect, it } from "vitest";
import { allowedEquipment, HOME_EQUIPMENT_TO_LIBRARY } from "@/lib/programs/equipment";

describe("allowedEquipment", () => {
  it("applies no filter for full gym or missing preferences", () => {
    expect(allowedEquipment(null)).toBeNull();
    expect(allowedEquipment({ equipment: "full_gym" })).toBeNull();
    expect(allowedEquipment({ equipment: null })).toBeNull();
  });

  it("restricts minimal equipment to bodyweight only", () => {
    expect(allowedEquipment({ equipment: "minimal" })).toEqual(new Set(["bodyweight"]));
  });

  it("maps home-gym items to the library equipment categories they unlock", () => {
    const allowed = allowedEquipment({ equipment: "home", homeEquipment: ["barbell", "dumbbells"] });
    expect(allowed).toEqual(new Set(["bodyweight", "barbell", "trapbar", "ezbar", "ez_bar", "plate", "dumbbell"]));
  });

  it("ignores a home item with no library mapping (e.g. a foam roller)", () => {
    expect(allowedEquipment({ equipment: "home", homeEquipment: ["foam_roller"] })).toEqual(new Set(["bodyweight"]));
  });

  it("home with no items selected still allows bodyweight", () => {
    expect(allowedEquipment({ equipment: "home", homeEquipment: [] })).toEqual(new Set(["bodyweight"]));
    expect(allowedEquipment({ equipment: "home" })).toEqual(new Set(["bodyweight"]));
  });
});

describe("HOME_EQUIPMENT_TO_LIBRARY", () => {
  it("never maps an item to bodyweight — that's always included separately", () => {
    for (const libraryEquipment of Object.values(HOME_EQUIPMENT_TO_LIBRARY).flat()) {
      expect(libraryEquipment).not.toBe("bodyweight");
    }
  });
});
