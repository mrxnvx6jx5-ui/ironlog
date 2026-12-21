"use client";

import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion";
import { poseAt, type ExercisePattern, type JointAngles } from "@/animations/types";
import squatPattern from "@/animations/patterns/squat.json";
import hingePattern from "@/animations/patterns/hinge.json";
import verticalPressPattern from "@/animations/patterns/vertical-press.json";

/**
 * Exercise overhaul Step 3 (docs/exercise-overhaul.md): a looping side-on
 * stick-silhouette of one movement pattern, built as a kinematic chain —
 * head, torso, pelvis (the hip joint), upper arm, forearm, hand, thigh,
 * shin, foot — each a rigid segment rotating around the joint at its near
 * end. Every joint's screen position is DERIVED, never authored: the chain
 * is walked outward from a single fixed point (the ankle — "feet planted"
 * is automatic, not a constraint to maintain by hand) using the angles in
 * src/animations/types.ts's JointAngles. See that file for the angle
 * convention (one formula, every joint, no exceptions).
 *
 * Colour: body fill is var(--bark-900) (Ironbark — the design system's
 * darkest neutral, reads as "ink" rather than a brand colour, which a
 * generic illustrative silhouette shouldn't be), the prop is
 * var(--color-brand-primary) (Ochre, already this app's "look at this"
 * colour — see the PLAY button on an exercise video) so the equipment reads
 * as distinct from the body at a glance, and the component's own background
 * tile is var(--color-bg-surface) so it sits as a card wherever it's
 * embedded. No hex codes, no dark-mode variant (RI Digital defines none —
 * see src/styles/ds/colors.css), no status colours (ochre is brand, not a
 * green/red pulled in to mean something it doesn't).
 *
 * Male/female share every joint and every angle — only segment lengths,
 * limb thickness and the torso's own outline (see torsoPath) differ, per
 * BODY_PROFILES below.
 */

const PATTERNS = {
  squat: squatPattern as ExercisePattern,
  hinge: hingePattern as ExercisePattern,
  vertical_press: verticalPressPattern as ExercisePattern,
} as const;

export type ExerciseAnimationPattern = keyof typeof PATTERNS;
export type ExerciseAnimationBody = "male" | "female";
export type ExerciseAnimationProp = "none" | "barbell" | "dumbbell" | "kettlebell" | "cable" | "bench";

export type ExerciseAnimationProps = {
  pattern: ExerciseAnimationPattern;
  body?: ExerciseAnimationBody;
  prop?: ExerciseAnimationProp;
  /** Rendered width/height in px — the internal viewBox is fixed, so this
   *  just scales the whole figure. Defaults to a sensible card size. */
  size?: number;
};

// ---- geometry -------------------------------------------------------

type Vec = [number, number];

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** The unit vector a segment points along — the one formula behind every
 *  joint in src/animations/types.ts's angle convention. */
function dir(angleDeg: number): Vec {
  const r = degToRad(angleDeg);
  return [Math.sin(r), -Math.cos(r)];
}

function add(p: Vec, direction: Vec, len: number): Vec {
  return [p[0] + direction[0] * len, p[1] + direction[1] * len];
}

type TorsoProfile = {
  hipFront: number; hipBack: number;
  waistFront: number; waistBack: number;
  /** "shoulder" doubles as the bust/chest measurement — the front-edge bump
   *  that reads as the one meaningful difference a side silhouette can show. */
  shoulderFront: number; shoulderBack: number;
  /** 0 to 1, how far up the hip-to-shoulder line the waist pinch sits. */
  waistT: number;
};

type BodyProfile = {
  footLen: number; footWidth: number;
  shinLen: number; thighLen: number; limbWidth: number;
  torsoLen: number;
  neckLen: number; headRadius: number;
  upperArmLen: number; forearmLen: number; handLen: number; armWidth: number;
  torso: TorsoProfile;
};

const BODY_PROFILES: Record<ExerciseAnimationBody, BodyProfile> = {
  male: {
    footLen: 26, footWidth: 11,
    shinLen: 48, thighLen: 48, limbWidth: 15,
    torsoLen: 56,
    neckLen: 10, headRadius: 13,
    upperArmLen: 30, forearmLen: 28, handLen: 10, armWidth: 12,
    torso: { hipFront: 11, hipBack: 9, waistFront: 11, waistBack: 9, shoulderFront: 15, shoulderBack: 12, waistT: 0.4 },
  },
  female: {
    footLen: 24, footWidth: 9,
    shinLen: 45, thighLen: 45, limbWidth: 11,
    torsoLen: 52,
    neckLen: 9, headRadius: 12,
    upperArmLen: 28, forearmLen: 26, handLen: 9, armWidth: 10,
    // Hourglass: hips widest, waist pinched in, shoulders/bust narrower than
    // hips but wider than the waist — the one outline difference from the
    // male profile's straight taper (shoulders widest, no pinch).
    torso: { hipFront: 13, hipBack: 11, waistFront: 8, waistBack: 7, shoulderFront: 11, shoulderBack: 9, waistT: 0.42 },
  },
};

const BODY_FILL = "var(--bark-900)";
const PROP_FILL = "var(--color-brand-primary)";
const BG_FILL = "var(--color-bg-surface)";
const GROUND_STROKE = "var(--color-border-default)";

const VB_WIDTH = 170;
const VB_HEIGHT = 230;
/** Fixed point the whole chain is built from — "feet planted" is a property
 *  of the rig, not something any pattern's keyframes have to maintain. */
const ANKLE: Vec = [78, 198];

type Pose = {
  ankle: Vec; knee: Vec; hip: Vec; shoulder: Vec; headCenter: Vec;
  elbow: Vec; wrist: Vec; handEnd: Vec; toe: Vec;
};

function computePose(angles: JointAngles, profile: BodyProfile): Pose {
  const knee = add(ANKLE, dir(angles.shin), profile.shinLen);
  const hip = add(knee, dir(angles.thigh), profile.thighLen);
  const shoulder = add(hip, dir(angles.torso), profile.torsoLen);
  const headCenter = add(shoulder, dir(angles.head), profile.neckLen + profile.headRadius);
  const elbow = add(shoulder, dir(angles.upperArm), profile.upperArmLen);
  const wrist = add(elbow, dir(angles.forearm), profile.forearmLen);
  const handEnd = add(wrist, dir(angles.hand), profile.handLen);
  const toe = add(ANKLE, dir(angles.foot), profile.footLen);
  return { ankle: ANKLE, knee, hip, shoulder, headCenter, elbow, wrist, handEnd, toe };
}

/** A tapered "stadium" shape from p1 (diameter w1) to p2 (diameter w2) — every
 *  limb segment and the foot. Two straight sides plus a round cap at each end. */
function capsulePath(p1: Vec, p2: Vec, w1: number, w2: number): string {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const r1 = w1 / 2, r2 = w2 / 2;
  const a1: Vec = [p1[0] + nx * r1, p1[1] + ny * r1];
  const a2: Vec = [p2[0] + nx * r2, p2[1] + ny * r2];
  const b2: Vec = [p2[0] - nx * r2, p2[1] - ny * r2];
  const b1: Vec = [p1[0] - nx * r1, p1[1] - ny * r1];
  return `M ${a1[0]} ${a1[1]} L ${a2[0]} ${a2[1]} A ${r2} ${r2} 0 0 1 ${b2[0]} ${b2[1]} L ${b1[0]} ${b1[1]} A ${r1} ${r1} 0 0 1 ${a1[0]} ${a1[1]} Z`;
}

/** The torso outline — see the BODY_PROFILES comment for what varies between
 *  male and female. Front/back edges each curve through a waist point via a
 *  quadratic bezier; the two edges share the hip and shoulder line ends. */
function torsoPath(hip: Vec, shoulder: Vec, profile: TorsoProfile): string {
  const dx = shoulder[0] - hip[0], dy = shoulder[1] - hip[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  // Perpendicular, front-facing side: the figure faces +x, and this sign
  // puts the bump on the +x side when the spine points roughly upward.
  const nx = uy, ny = -ux;
  const waist: Vec = [hip[0] + ux * len * profile.waistT, hip[1] + uy * len * profile.waistT];
  const offset = (base: Vec, d: number): Vec => [base[0] + nx * d, base[1] + ny * d];

  const hipF = offset(hip, profile.hipFront);
  const waistF = offset(waist, profile.waistFront);
  const shoulderF = offset(shoulder, profile.shoulderFront);
  const hipB = offset(hip, -profile.hipBack);
  const waistB = offset(waist, -profile.waistBack);
  const shoulderB = offset(shoulder, -profile.shoulderBack);

  return (
    `M ${hipF[0]} ${hipF[1]} Q ${waistF[0]} ${waistF[1]} ${shoulderF[0]} ${shoulderF[1]} ` +
    `L ${shoulderB[0]} ${shoulderB[1]} Q ${waistB[0]} ${waistB[1]} ${hipB[0]} ${hipB[1]} Z`
  );
}

function Prop({ prop, pose }: { prop: ExerciseAnimationProp; pose: Pose }) {
  if (prop === "none") return null;
  const [hx, hy] = pose.handEnd;

  if (prop === "barbell") {
    return (
      <g stroke={PROP_FILL} fill={PROP_FILL}>
        <line x1={hx - 46} y1={hy} x2={hx + 46} y2={hy} strokeWidth={3} />
        <circle cx={hx - 40} cy={hy} r={9} />
        <circle cx={hx + 40} cy={hy} r={9} />
      </g>
    );
  }
  if (prop === "dumbbell") {
    return (
      <g stroke={PROP_FILL} fill={PROP_FILL}>
        <line x1={hx - 11} y1={hy} x2={hx + 11} y2={hy} strokeWidth={3} />
        <circle cx={hx - 11} cy={hy} r={7} />
        <circle cx={hx + 11} cy={hy} r={7} />
      </g>
    );
  }
  if (prop === "kettlebell") {
    const bellCenter: Vec = [hx, hy + 17];
    return (
      <g stroke={PROP_FILL} fill="none" strokeWidth={3}>
        <path d={`M ${hx - 6} ${hy} Q ${hx} ${hy - 9} ${hx + 6} ${hy}`} />
        <circle cx={bellCenter[0]} cy={bellCenter[1]} r={13} fill={PROP_FILL} stroke="none" />
      </g>
    );
  }
  if (prop === "cable") {
    // A fixed low-pulley anchor near the figure's base, independent of pose.
    const anchor: Vec = [ANKLE[0] + 44, ANKLE[1] + 18];
    return (
      <g stroke={PROP_FILL} fill={PROP_FILL}>
        <line x1={hx} y1={hy} x2={anchor[0]} y2={anchor[1]} strokeWidth={2} />
        <rect x={anchor[0] - 6} y={anchor[1] - 6} width={12} height={12} />
      </g>
    );
  }
  // bench: a static flat bench behind the figure — doesn't track the pose,
  // since none of Step 3's three patterns are performed lying/seated on one.
  const topY = ANKLE[1] - 26;
  return (
    <g stroke={PROP_FILL} fill={PROP_FILL}>
      <rect x={ANKLE[0] - 74} y={topY} width={62} height={9} rx={2} />
      <line x1={ANKLE[0] - 70} y1={topY + 9} x2={ANKLE[0] - 70} y2={ANKLE[1]} strokeWidth={3} />
      <line x1={ANKLE[0] - 16} y1={topY + 9} x2={ANKLE[0] - 16} y2={ANKLE[1]} strokeWidth={3} />
    </g>
  );
}

/** Two capsules sharing a joint have different end-radii, so their rounded
 *  caps don't quite fill each other's corner — a small notch of background
 *  shows through at the seam. A filled circle sized to the wider of the two
 *  radii, centred on the joint, covers it — the usual trick for jointed
 *  vector figures, and cheaper than mitring the capsule paths themselves. */
function jointCap(point: Vec, radius: number) {
  return <circle cx={point[0]} cy={point[1]} r={radius} />;
}

function Figure({ pose, profile }: { pose: Pose; profile: BodyProfile }) {
  const limbR = profile.limbWidth / 2;
  const armR = profile.armWidth / 2;
  return (
    <g fill={BODY_FILL} stroke="none">
      <path d={capsulePath(pose.ankle, pose.toe, profile.footWidth, profile.footWidth * 0.7)} />
      <path d={capsulePath(pose.ankle, pose.knee, profile.limbWidth * 0.85, profile.limbWidth)} />
      <path d={capsulePath(pose.knee, pose.hip, profile.limbWidth, profile.limbWidth * 0.95)} />
      {jointCap(pose.knee, limbR)}
      {jointCap(pose.hip, (profile.limbWidth * 0.95) / 2)}
      <path d={torsoPath(pose.hip, pose.shoulder, profile.torso)} />
      <path d={capsulePath(pose.shoulder, pose.elbow, profile.armWidth, profile.armWidth * 0.85)} />
      <path d={capsulePath(pose.elbow, pose.wrist, profile.armWidth * 0.85, profile.armWidth * 0.7)} />
      <path d={capsulePath(pose.wrist, pose.handEnd, profile.armWidth * 0.6, profile.armWidth * 0.5)} />
      {jointCap(pose.shoulder, armR)}
      {jointCap(pose.elbow, armR * 0.85)}
      {jointCap(pose.wrist, armR * 0.7)}
      <circle cx={pose.headCenter[0]} cy={pose.headCenter[1]} r={profile.headRadius} />
    </g>
  );
}

export function ExerciseAnimation({ pattern, body = "male", prop = "none", size = 120 }: ExerciseAnimationProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [phase, setPhase] = useState(0);
  const rafRef = useRef<number | undefined>(undefined);
  const startRef = useRef<number | undefined>(undefined);

  const exercisePattern = PATTERNS[pattern];
  const profile = BODY_PROFILES[body];

  useEffect(() => {
    if (reducedMotion) {
      setPhase(0.5); // static mid-rep pose, not the resting top-of-rep one
      return;
    }
    startRef.current = undefined;
    const tick = (now: number) => {
      if (startRef.current == null) startRef.current = now;
      const elapsed = now - startRef.current;
      setPhase((elapsed % exercisePattern.loopDurationMs) / exercisePattern.loopDurationMs);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [reducedMotion, exercisePattern.loopDurationMs]);

  const angles = poseAt(exercisePattern, phase);
  const pose = computePose(angles, profile);

  return (
    <svg
      width={size}
      height={(size * VB_HEIGHT) / VB_WIDTH}
      viewBox={`0 0 ${VB_WIDTH} ${VB_HEIGHT}`}
      role="img"
      aria-label={`${pattern.replace("_", " ")} exercise animation, ${body} figure${prop !== "none" ? ` with ${prop}` : ""}`}
    >
      <rect x={0} y={0} width={VB_WIDTH} height={VB_HEIGHT} rx={10} fill={BG_FILL} />
      <line x1={14} y1={ANKLE[1]} x2={VB_WIDTH - 14} y2={ANKLE[1]} stroke={GROUND_STROKE} strokeWidth={1.5} />
      <Prop prop={prop} pose={pose} />
      <Figure pose={pose} profile={profile} />
    </svg>
  );
}
