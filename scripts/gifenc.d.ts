/** The part of `gifenc` that the pictures use; it comes without types. */
declare module 'gifenc' {
  type Palette = number[][];
  const gifenc: {
    readonly GIFEncoder: () => {
      writeFrame(index: Uint8Array, width: number, height: number, options: { palette?: Palette; delay: number; dispose: number; transparent: boolean; transparentIndex: number }): void;
      finish(): void;
      bytes(): Uint8Array;
    };
    readonly quantize: (rgba: Uint8ClampedArray, maxColors: number) => Palette;
    readonly applyPalette: (rgba: Uint8ClampedArray, palette: Palette) => Uint8Array;
  };
  export default gifenc;
}
