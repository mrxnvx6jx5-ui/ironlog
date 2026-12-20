import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Mocked before importing the module under test so the wrapper picks it up.
const authedMock = vi.fn();
vi.mock("@/lib/api-auth", () => ({ authed: () => authedMock() }));

const { authedRoute, badRequest, parseBody, serverError } = await import("@/lib/api-route");

const OK = { error: null, userId: "user_123", db: { marker: "admin-client" } };

function req(body?: unknown): Request {
  return new Request("https://example.test/api/thing", {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  authedMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("authedRoute", () => {
  it("passes userId, db, request and params to the handler", async () => {
    authedMock.mockResolvedValue(OK);
    const handler = vi.fn().mockResolvedValue(new Response("ok"));

    await authedRoute<{ id: string }>(handler)(req(), { params: Promise.resolve({ id: "abc" }) });

    expect(handler).toHaveBeenCalledOnce();
    const ctx = handler.mock.calls[0][0];
    expect(ctx.userId).toBe("user_123");
    expect(ctx.db).toEqual({ marker: "admin-client" });
    expect(ctx.params).toEqual({ id: "abc" });
  });

  it("gives static routes an empty params object rather than undefined", async () => {
    authedMock.mockResolvedValue(OK);
    const handler = vi.fn().mockResolvedValue(new Response("ok"));
    await authedRoute(handler)(req(), undefined);
    expect(handler.mock.calls[0][0].params).toEqual({});
  });

  it("returns the auth error and never runs the handler when unauthenticated", async () => {
    const unauthorized = new Response("no", { status: 401 });
    authedMock.mockResolvedValue({ error: unauthorized, userId: null, db: null });
    const handler = vi.fn();

    const res = await authedRoute(handler)(req(), undefined);

    expect(res.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });

  it("converts a thrown error into a 500 instead of crashing the route", async () => {
    authedMock.mockResolvedValue(OK);
    const res = await authedRoute(async () => {
      throw new Error("boom");
    })(req(), undefined);

    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({ error: "Internal server error" });
  });

  it("logs the failure so a 500 isn't silent", async () => {
    authedMock.mockResolvedValue(OK);
    await authedRoute(async () => {
      throw new Error("boom");
    })(req(), undefined);
    expect(console.error).toHaveBeenCalled();
  });

  it("catches a failure inside authed() itself", async () => {
    authedMock.mockRejectedValue(new Error("clerk down"));
    const res = await authedRoute(async () => new Response("ok"))(req(), undefined);
    expect(res.status).toBe(500);
  });

  it("passes the handler's own response through untouched", async () => {
    authedMock.mockResolvedValue(OK);
    const res = await authedRoute(async () => new Response("body", { status: 201 }))(req(), undefined);
    expect(res.status).toBe(201);
    await expect(res.text()).resolves.toBe("body");
  });
});

describe("parseBody", () => {
  const schema = z.object({ reps: z.number().int().min(1) });

  it("returns parsed data for a valid body", async () => {
    const result = await parseBody(req({ reps: 5 }), schema);
    expect(result).toEqual({ ok: true, data: { reps: 5 } });
  });

  it("returns a 422 for a body that fails validation", async () => {
    const result = await parseBody(req({ reps: 0 }), schema);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(422);
    await expect(result.response.json()).resolves.toMatchObject({ error: "Invalid input" });
  });

  it("treats malformed or missing JSON as invalid input, not a crash", async () => {
    const bad = new Request("https://example.test/x", { method: "POST", body: "not json" });
    const result = await parseBody(bad, schema);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(422);

    const empty = await parseBody(req(), schema);
    expect(empty.ok).toBe(false);
  });

  it("uses a caller-supplied message", async () => {
    const result = await parseBody(req({}), schema, "Invalid session");
    if (result.ok) throw new Error("expected failure");
    await expect(result.response.json()).resolves.toMatchObject({ error: "Invalid session" });
  });
});

describe("error helpers", () => {
  it("serverError is a generic 500 — the real message is logged, not sent to the client", async () => {
    const res = serverError("duplicate key value violates unique constraint \"LibraryExercise_name_key\"");
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({ error: "Internal server error" });
  });

  it("logs the real message so it isn't lost", () => {
    serverError("db exploded");
    expect(console.error).toHaveBeenCalledWith("[api] database error", "db exploded");
  });

  it("badRequest defaults to 422 and accepts an override", async () => {
    expect(badRequest("nope").status).toBe(422);
    expect(badRequest("gone", 404).status).toBe(404);
  });
});
