import { describe, expect, it } from "vitest";

import { AiChatBodySchema } from "../src/schemas/index.js";

describe("AiChatBodySchema", () => {
  it("accepts a user message with text parts", () => {
    const result = AiChatBodySchema.safeParse({
      messages: [
        {
          id: "1",
          role: "user",
          parts: [{ type: "text", text: "Oi" }],
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it("rejects an empty messages array", () => {
    const result = AiChatBodySchema.safeParse({ messages: [] });

    expect(result.success).toBe(false);
  });

  it("rejects a message without parts", () => {
    const result = AiChatBodySchema.safeParse({
      messages: [{ id: "1", role: "user" }],
    });

    expect(result.success).toBe(false);
  });

  it("rejects an invalid role", () => {
    const result = AiChatBodySchema.safeParse({
      messages: [{ id: "1", role: "tool", parts: [] }],
    });

    expect(result.success).toBe(false);
  });
});
