"use client";

import { notFound } from "next/navigation";
import GeneratePage from "@/app/(dashboard)/generate/page";
import { installDevFetchStub, jsonResponse, exact } from "@/lib/dev/fetch-stub";
import { DEV_LIBRARY, DEV_PREFERENCES, DEV_DRAFT_PROGRAM } from "@/lib/dev/generate-fixtures";

/**
 * Program creation Step 3 (docs/program-creation.md): dev-only preview of the
 * real New program screen (src/app/(dashboard)/generate/page.tsx) against
 * invented preferences and library data. 404s outside development, same
 * convention as every other src/app/dev page.
 *
 * Starts on the form. Clicking "Generate" (the stubbed /api/ai call returns
 * immediately) reaches the draft-preview state, including the per-session
 * type tags.
 */
export default function GeneratePreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();

  installDevFetchStub([
    exact("/api/ai/logs", () => jsonResponse([])),
    exact("/api/onboarding", () => jsonResponse({ preferences: DEV_PREFERENCES })),
    exact("/api/library", () => jsonResponse({ exercises: DEV_LIBRARY })),
    exact("/api/ai", () => jsonResponse({ generationId: "dev-gen-1", model: "claude-opus-4-8", program: DEV_DRAFT_PROGRAM }), "POST"),
  ]);

  return <GeneratePage />;
}
