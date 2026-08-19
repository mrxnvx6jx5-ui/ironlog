/* RI Digital design system — component layer.
   Ported from the `RI Digital Design System` project in Claude (design-system
   project 055c80fd-3673-4f26-b289-5ca565fab381). Tokens live in
   src/styles/ds/ and are imported by src/app/globals.css.

   Additions made for IronLog, all clearly marked in their own files:
     Button  — `danger` variant (status colours, not brand)
     Tag     — `success` / `danger` tones
     Input   — `Select`, which the guide does not define
     Switch  — iOS-style toggle, which the guide does not define

   The brand guide defines no product UI, so anything above these primitives is
   IronLog's own composition. Keep new surfaces built from these parts rather
   than fresh inline styles. */

export { Button } from "./Button";
export type { ButtonProps, ButtonVariant, ButtonSize } from "./Button";

export { Card, CardTitle, CardBody, CardEyebrow } from "./Card";
export type { CardProps, CardTone } from "./Card";

export { Tag } from "./Tag";
export type { TagProps, TagTone, TagSize } from "./Tag";

export { Link } from "./Link";
export type { LinkProps } from "./Link";

export { Input, Select, labelStyle } from "./Input";
export type { InputProps, SelectProps } from "./Input";

export { Switch } from "./Switch";
export type { SwitchProps } from "./Switch";

export { Textarea } from "./Textarea";
export type { TextareaProps } from "./Textarea";
