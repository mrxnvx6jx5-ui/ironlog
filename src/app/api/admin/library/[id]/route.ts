import { NextResponse } from "next/server";
import { adminRoute } from "@/lib/admin/route";
import { badRequest, serverError } from "@/lib/api-route";
import { LIBRARY_SELECT, shapeLibraryRow, type LibraryRow } from "@/lib/admin/library-row";

/** One exercise, for the edit screen (`/admin/library/[id]`) — the same shape
 *  the list GET returns per row, so the two never disagree. */
export const GET = adminRoute<{ id: string }>(async ({ db, params }) => {
  const { data, error } = await db
    .from("LibraryExercise")
    .select(LIBRARY_SELECT)
    .eq("id", params.id)
    .maybeSingle();
  if (error) return serverError(error.message);
  if (!data) return badRequest("Not found", 404);

  return NextResponse.json(shapeLibraryRow(data as unknown as LibraryRow));
});
