"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Input } from "@/components/ds";
import Notice from "@/components/app/Notice";

export type DeleteUserDialogUser = { id: string; email: string | null };

export type DeleteUserDialogProps = {
  user: DeleteUserDialogUser;
  onClose: () => void;
  /** Called once the account and its data are confirmed gone. */
  onDeleted: () => void;
};

/**
 * docs/admin-ui.md finding #12/#13: deleting used to be two taps with no
 * naming of what's lost, and a database failure after the sign-in account
 * was already removed had no way to retry. This names the account, requires
 * typing its email to enable the button, and — because the server (Step 1)
 * now tolerates a Clerk account that's already gone — a failed delete can
 * simply be retried by pressing the same button again rather than needing a
 * separate recovery path.
 *
 * Same dialog scaffold as EditSetSheet (overlay, bottom sheet, focus trap,
 * Escape to close).
 */
export default function DeleteUserDialog({ user, onClose, onDeleted }: DeleteUserDialogProps) {
  const [emailInput, setEmailInput] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = `delete-user-${user.id}-title`;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const targetEmail = (user.email ?? "").trim().toLowerCase();
  const matches = targetEmail.length > 0 && emailInput.trim().toLowerCase() === targetEmail;

  async function handleDelete() {
    if (!matches || deleting) return;
    setDeleting(true);
    setError(null);
    const res = await fetch("/api/admin/users", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id }),
    });
    if (res.ok) {
      onDeleted();
      return;
    }
    const data = await res.json().catch(() => ({}));
    setError(data.error || "Could not delete this account. Check your connection and try again.");
    setDeleting(false);
  }

  return (
    <div
      style={{
        position: "fixed", inset: 0, background: "var(--color-overlay-scrim, rgba(0,0,0,0.4))",
        display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 100,
      }}
      onClick={deleting ? undefined : onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: "480px", maxHeight: "90dvh", overflowY: "auto",
          background: "var(--color-bg-page)", borderRadius: "var(--radius-lg) var(--radius-lg) 0 0",
          padding: "var(--space-4)", paddingBottom: "max(var(--space-4), env(safe-area-inset-bottom))",
          boxShadow: "var(--shadow-lift)",
        }}
      >
        <h2 id={titleId} style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h3-size)", fontWeight: 700, color: "var(--color-status-danger)", margin: "0 0 var(--space-3)" }}>
          Delete {user.email ?? "this account"}?
        </h2>

        <Notice tone="danger" label="PERMANENT">
          This permanently removes {user.email ?? "this account"}&apos;s programs and workout history. It can&apos;t be undone.
        </Notice>

        {error && <Notice tone="danger">{error}</Notice>}

        <Input
          label={`Type the account's email to confirm: ${user.email ?? ""}`}
          value={emailInput}
          onChange={(e) => setEmailInput(e.target.value)}
          placeholder={user.email ?? ""}
          autoComplete="off"
          wrapperStyle={{ marginBottom: "var(--gap-section)" }}
        />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--gap-inline)" }}>
          <Button variant="outline" onClick={onClose} disabled={deleting}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDelete} disabled={!matches || deleting}>
            {deleting ? "Deleting…" : "Delete account"}
          </Button>
        </div>
      </div>
    </div>
  );
}
