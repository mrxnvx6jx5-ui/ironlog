"use client";

import { removeSetRowBtn } from "@/components/app/log/styles";

/**
 * The remove affordance for one set — only rendered once "Edit sets" is on
 * for its card (docs/ui-refactor.md, problem #3: "Move remove out of the
 * row, away from the tick... Propose one visible method, such as an 'Edit
 * sets' toggle on the card."). A full row of its own, well clear of the tick
 * above it, rather than a second control squeezed into the set row.
 */
export default function RemoveSetRow({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button type="button" onClick={onRemove} title={`Remove ${label}`} aria-label={`Remove ${label}`} style={removeSetRowBtn}>
      Remove {label}
    </button>
  );
}
