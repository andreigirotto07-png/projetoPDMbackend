import { beforeEach, describe, expect, it, vi } from "vitest";

const { userFindUnique } = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
}));

vi.mock("../src/lib/db.js", () => ({
  prisma: {
    user: {
      findUnique: userFindUnique,
    },
  },
}));

import { GetUserTrainData } from "../src/usecases/GetUserTrainData.js";

describe("GetUserTrainData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns mapped train data when all fields are present", async () => {
    userFindUnique.mockResolvedValue({
      id: "user-1",
      name: "Andre",
      weightInGrams: 82500,
      heightInCentimeters: 175,
      age: 28,
      bodyFatPercentage: 18,
    });

    const result = await new GetUserTrainData().execute({ userId: "user-1" });

    expect(result).toEqual({
      userId: "user-1",
      userName: "Andre",
      weightInGrams: 82500,
      heightInCentimeters: 175,
      age: 28,
      bodyFatPercentage: 18,
    });
    expect(userFindUnique).toHaveBeenCalledWith({
      where: { id: "user-1" },
      select: {
        id: true,
        name: true,
        weightInGrams: true,
        heightInCentimeters: true,
        age: true,
        bodyFatPercentage: true,
      },
    });
  });

  it("returns null when the user does not exist", async () => {
    userFindUnique.mockResolvedValue(null);

    const result = await new GetUserTrainData().execute({ userId: "missing" });

    expect(result).toBeNull();
  });

  it("returns null when any train data field is missing", async () => {
    userFindUnique.mockResolvedValue({
      id: "user-1",
      name: "Andre",
      weightInGrams: 82500,
      heightInCentimeters: null,
      age: 28,
      bodyFatPercentage: 18,
    });

    const result = await new GetUserTrainData().execute({ userId: "user-1" });

    expect(result).toBeNull();
  });
});
