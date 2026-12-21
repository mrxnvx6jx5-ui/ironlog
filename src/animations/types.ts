/**
 * Exercise overhaul Step 3 (docs/exercise-overhaul.md): the keyframe format
 * for src/animations/patterns/*.json, and the joint-angle vocabulary
 * ExerciseAnimation.tsx's forward kinematics consumes.
 *
 * ANGLE CONVENTION (the same for every joint, no exceptions):
 *   Degrees, measured from "straight up", increasing CLOCKWISE as drawn on
 *   screen, for a figure that always faces right (+x). So:
 *     0°   = segment points straight up
 *     90°  = segment points straight forward (the direction the figure faces)
 *     180° = segment points straight down
 *     270° = segment points straight back
 *   Every joint's position is derived — nothing is authored as an x/y
 *   coordinate. The chain is built bottom-up from a single fixed point (the
 *   ankle, "feet planted"): each segment's far end is the near end plus the
 *   segment's own length in the direction its angle points, going distal to
 *   proximal up the legs/spine and proximal to distal out the arms. See the
 *   ANCHORS table in ExerciseAnimation.tsx for the exact per-segment sign.
 *
 * Standing-still reference angles (what "neutral" looks like): shin ≈ 0,
 * thigh ≈ 0, torso ≈ 0, head ≈ 0 (the whole body stacked straight up from the
 * ankle), upperArm ≈ 180, forearm ≈ 180, hand ≈ 180 (arms hanging straight
 * down), foot ≈ 90 (lying flat along the ground, pointing forward).
 *
 * `hand` and `forearm` are kept equal in every pattern so far — no pattern
 * yet needs independent wrist motion, so there's no dedicated wrist flexion
 * modelled beyond "the hand continues the forearm's line."
 */
export type JointAngles = {
  foot: number;
  shin: number;
  thigh: number;
  torso: number;
  head: number;
  upperArm: number;
  forearm: number;
  hand: number;
};

export type Keyframe = JointAngles & {
  /** Position in the loop, 0 to 1. The first and last keyframe should match
   *  (angles equal) so the loop has no visible seam. */
  time: number;
};

export type ExercisePattern = {
  name: string;
  /** Prose restatement of the angle convention above, kept on the JSON file
   *  itself so a reader doesn't have to go find this file to check it. */
  angleConvention: string;
  loopDurationMs: number;
  keyframes: Keyframe[];
};

export const JOINT_KEYS = ["foot", "shin", "thigh", "torso", "head", "upperArm", "forearm", "hand"] as const;

/** Linear interpolation between two keyframes' angle for one joint — always
 *  the short way around the circle (e.g. 350° -> 10° moves +20°, not -340°),
 *  so no pattern has to avoid crossing the 0°/360° seam by hand. */
function lerpAngle(a: number, b: number, t: number): number {
  let delta = ((b - a + 180) % 360) - 180;
  if (delta < -180) delta += 360;
  return a + delta * t;
}

/** The pose at time `t` (0 to 1, wrapped — t=1.2 behaves like t=0.2) by
 *  linearly interpolating between whichever two authored keyframes bracket
 *  it. Patterns are small (3-6 keyframes) and this runs once per animation
 *  frame, so a linear scan is simpler than anything smarter and fast enough. */
export function poseAt(pattern: ExercisePattern, t: number): JointAngles {
  const frames = pattern.keyframes;
  const wrapped = ((t % 1) + 1) % 1;

  let prev = frames[0];
  let next = frames[frames.length - 1];
  for (let i = 0; i < frames.length - 1; i++) {
    if (wrapped >= frames[i].time && wrapped <= frames[i + 1].time) {
      prev = frames[i];
      next = frames[i + 1];
      break;
    }
  }

  const span = next.time - prev.time;
  const localT = span === 0 ? 0 : (wrapped - prev.time) / span;

  const pose = {} as JointAngles;
  for (const key of JOINT_KEYS) pose[key] = lerpAngle(prev[key], next[key], localT);
  return pose;
}
