import { describe, expect, it } from "vitest";
import { readAllPages, LIBRARY_PAGE_SIZE } from "@/lib/programs/library-reader";

/**
 * docs/admin-ui.md Step 1: the paged library reader. `fakeTable(total)` is a
 * stand-in for a real `.range(from, to)` call — it always answers a full
 * 1,000-row request with however many rows actually exist in that slice,
 * which is exactly what Postgres does.
 */

function fakeTable(total: number) {
  const calls: Array<[number, number]> = [];
  const fetchPage = (from: number, to: number) => {
    calls.push([from, to]);
    const start = Math.min(from, total);
    const end = Math.min(total, to + 1);
    const data = Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i);
    return Promise.resolve({ data, error: null });
  };
  return { fetchPage, calls };
}

describe("readAllPages", () => {
  it("999 rows — a single, short page is proof there's nothing left", async () => {
    const { fetchPage, calls } = fakeTable(999);
    const { data, error } = await readAllPages(fetchPage);
    expect(error).toBeNull();
    expect(data).toEqual(Array.from({ length: 999 }, (_, i) => i));
    expect(calls).toEqual([[0, 999]]);
  });

  it("1,000 rows — a full first page forces a second, empty one", async () => {
    const { fetchPage, calls } = fakeTable(1000);
    const { data } = await readAllPages(fetchPage);
    expect(data).toEqual(Array.from({ length: 1000 }, (_, i) => i));
    expect(calls).toEqual([[0, 999], [1000, 1999]]);
  });

  it("1,001 rows — the second page has exactly one row", async () => {
    const { fetchPage, calls } = fakeTable(1001);
    const { data } = await readAllPages(fetchPage);
    expect(data).toEqual(Array.from({ length: 1001 }, (_, i) => i));
    expect(calls).toEqual([[0, 999], [1000, 1999]]);
  });

  it("1,700 rows — two pages, no duplicate or missing rows in between", async () => {
    const { fetchPage, calls } = fakeTable(1700);
    const { data } = await readAllPages(fetchPage);
    expect(data).toEqual(Array.from({ length: 1700 }, (_, i) => i));
    expect(calls).toEqual([[0, 999], [1000, 1999]]);
  });

  it("an empty library stops after the first (empty) page", async () => {
    const { fetchPage, calls } = fakeTable(0);
    const { data } = await readAllPages(fetchPage);
    expect(data).toEqual([]);
    expect(calls).toEqual([[0, 999]]);
  });

  it("surfaces a failure on a later page rather than returning a partial list", async () => {
    const calls: Array<[number, number]> = [];
    const fetchPage = (from: number, to: number) => {
      calls.push([from, to]);
      if (from === 0) return Promise.resolve({ data: Array.from({ length: 1000 }, (_, i) => i), error: null });
      return Promise.resolve({ data: null, error: { message: "connection reset" } });
    };
    const { data, error } = await readAllPages(fetchPage);
    expect(error).toEqual({ message: "connection reset" });
    expect(data).toBeNull();
    expect(calls).toEqual([[0, 999], [1000, 1999]]);
  });

  it("surfaces a failure on the very first page", async () => {
    const fetchPage = () => Promise.resolve({ data: null, error: { message: "timeout" } });
    const { data, error } = await readAllPages(fetchPage);
    expect(error).toEqual({ message: "timeout" });
    expect(data).toBeNull();
  });

  it("the page size is the documented 1,000", () => {
    expect(LIBRARY_PAGE_SIZE).toBe(1000);
  });
});
