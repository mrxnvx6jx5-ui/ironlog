/** No official types published for `potrace` — minimal ambient declaration
 *  covering just what scripts/trace-everkinetic.ts uses. */
declare module "potrace" {
  type TraceOptions = {
    threshold?: number;
    color?: string;
    background?: string;
  };
  export function trace(
    image: Buffer | string,
    options: TraceOptions,
    callback: (err: Error | null, svg: string) => void,
  ): void;
}
