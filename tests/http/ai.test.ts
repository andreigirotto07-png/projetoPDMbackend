import { beforeEach, describe, expect, it, vi } from "vitest";

type RawResponse = {
  writeHead: (status: number, headers: Record<string, string>) => void;
  end: (body: string) => void;
};

const mocks = vi.hoisted(() => {
  const pipeUIMessageStreamToResponse = vi.fn(async (response: RawResponse) => {
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "x-vercel-ai-ui-message-stream": "v1",
    });
    response.end('data: {"type":"text-delta","text":"OI"}\n\ndata: [DONE]\n\n');
  });

  return {
    getSession: vi.fn(),
    pipeUIMessageStreamToResponse,
    streamText: vi.fn(() => ({ pipeUIMessageStreamToResponse })),
  };
});

vi.mock("../../src/lib/auth.js", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();

  return { ...actual, streamText: mocks.streamText };
});

import { aiRoutes } from "../../src/routes/ai.js";
import { createTestApp } from "./helpers.js";

const validBody = {
  messages: [
    {
      id: "1",
      role: "user",
      parts: [{ type: "text", text: "Oi" }],
    },
  ],
};

const injectChat = async (body: unknown, authenticated: boolean) => {
  mocks.getSession.mockResolvedValue(
    authenticated ? { user: { id: "user-1" } } : null,
  );

  const app = await createTestApp();
  await app.register(aiRoutes);

  return app.inject({
    method: "POST",
    url: "/ai",
    payload: body,
    headers: { "content-type": "application/json" },
  });
};

describe("POST /ai", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when there is no session", async () => {
    const response = await injectChat(validBody, false);

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: "Unauthorized",
      code: "UNAUTHORIZED",
    });
    expect(mocks.streamText).not.toHaveBeenCalled();
  });

  it("returns 400 when messages is empty", async () => {
    const response = await injectChat({ messages: [] }, false);

    expect(response.statusCode).toBe(400);
  });

  it("returns 400 when a message has an invalid role", async () => {
    const response = await injectChat(
      { messages: [{ id: "1", role: "tool", parts: [] }] },
      false,
    );

    expect(response.statusCode).toBe(400);
  });

  it("streams a UI message stream response for an authenticated user", async () => {
    const response = await injectChat(validBody, true);

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.headers["x-vercel-ai-ui-message-stream"]).toBe("v1");
    expect(response.body).toContain('"type":"text-delta"');
    expect(mocks.streamText).toHaveBeenCalledTimes(1);
    expect(mocks.streamText).toHaveBeenCalledWith(
      expect.objectContaining({ stopWhen: expect.any(Function) }),
    );
    expect(mocks.pipeUIMessageStreamToResponse).toHaveBeenCalledTimes(1);
  });
});
