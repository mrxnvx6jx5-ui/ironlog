import { Card } from "@/components/ds";
import { eyebrow } from "@/components/ds/text";

/**
 * A single headline figure — total lifted, sets logged, estimated 1RM.
 *
 * This existed three times (history/exercise, history/import, log) at 24px,
 * 26px and 28px, two with the label under the value and one over it. Those
 * differences were drift rather than intent, so they're standardised here:
 * value first in Rokkitt, mono label beneath.
 *
 * `boxed` is the one real distinction — the exercise-detail grid needs each
 * figure on its own Sand well; inline rows don't.
 */
export default function Stat({
  value,
  label,
  boxed = false,
}: {
  value: string;
  label: string;
  boxed?: boolean;
}) {
  const body = (
    <>
      <div
        style={{
          fontFamily: "var(--font-display)",
          fontSize: "26px",
          fontWeight: 700,
          color: "var(--color-brand-primary)",
          lineHeight: 1.1,
        }}
      >
        {value}
      </div>
      <div style={eyebrow}>{label}</div>
    </>
  );

  if (!boxed) return <div>{body}</div>;

  return (
    <Card tone="surface" padding="var(--space-3)" style={{ textAlign: "center" }}>
      {body}
    </Card>
  );
}
