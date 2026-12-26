import { vi } from 'vitest';

/** As much of WebGPU as is used here, on a page with an HDR screen: what it is given, in order, and what shows. Comes after `mockCanvases`, and `vi.restoreAllMocks` and `vi.unstubAllGlobals` take it away. */
export class FakeGpu {
  readonly screen = Object.assign(new EventTarget(), { matches: true });
  /** The most pixels along a side; the mode a canvas is configured in shows in what it says of that only where it `knowsModes`. */
  most = 8192;
  knowsModes = true;
  /** What throws. */
  broken: 'configure' | 'copy' | null = null;
  asked = 0;
  drawn = 0;
  brightness = 0;
  /** Of the last copy to a texture: from where, and its size. */
  copied: { readonly source: HTMLCanvasElement; readonly origin: readonly number[]; readonly size: readonly number[] } | null = null;
  textures = 0;
  readonly configured = new Set<HTMLCanvasElement>();
  private readonly contexts = new Map<HTMLCanvasElement, unknown>();
  private loses: () => void = () => undefined;
  adapter: () => Promise<unknown> = () => Promise.resolve({ limits: { maxTextureDimension2D: this.most }, requestDevice: () => Promise.resolve(this.device()) });

  constructor() {
    const flat = vi.mocked(HTMLCanvasElement.prototype.getContext).getMockImplementation() as unknown as (this: HTMLCanvasElement) => unknown;
    const kinds = new WeakMap<HTMLCanvasElement, string>();
    const contextOf = (canvas: HTMLCanvasElement) => this.contextOf(canvas);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
      if ((kinds.get(this) ?? kind) !== kind) return null;
      kinds.set(this, kind);
      return (kind === 'webgpu' ? contextOf(this) : flat.call(this)) as never;
    } as never);
    vi.stubGlobal('navigator', { gpu: this });
    const { matchMedia } = window;
    vi.spyOn(window, 'matchMedia').mockImplementation(query => (query.includes('dynamic-range') ? this.screen as unknown as MediaQueryList : matchMedia.call(window, query)));
  }

  requestAdapter(): Promise<unknown> {
    this.asked++;
    return this.adapter();
  }

  lose(): void {
    this.loses();
  }

  private contextOf(canvas: HTMLCanvasElement): unknown {
    let mode: string | undefined;
    const context = this.contexts.get(canvas) ?? {
      configure: ({ toneMapping }: { toneMapping: { mode: string } }) => {
        if (this.broken === 'configure') throw new TypeError('format');
        mode = this.knowsModes ? toneMapping.mode : undefined;
        this.configured.add(canvas);
      },
      unconfigure: () => this.configured.delete(canvas),
      getConfiguration: () => ({ toneMapping: mode && { mode } }),
      getCurrentTexture: () => {
        if (!this.configured.has(canvas)) throw new Error('The canvas is not configured.');
        return { createView: () => ({}) };
      },
    };
    this.contexts.set(canvas, context);
    return context;
  }

  private device(): unknown {
    return {
      lost: new Promise<void>(resolve => { this.loses = resolve; }),
      createShaderModule: () => ({}),
      createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }),
      createBuffer: () => ({}),
      createBindGroup: () => ({}),
      createTexture: ({ size: [width, height] }: { size: number[] }) => {
        this.textures++;
        return { width, height, createView: () => ({}), destroy: () => this.textures-- };
      },
      createCommandEncoder: () => ({ beginRenderPass: () => ({ setPipeline: () => undefined, setBindGroup: () => undefined, draw: () => this.drawn++, end: () => undefined }), finish: () => ({}) }),
      queue: {
        copyExternalImageToTexture: ({ source, origin }: { source: HTMLCanvasElement; origin: number[] }, _to: unknown, size: number[]) => {
          if (this.broken === 'copy') throw new Error('memory');
          this.copied = { source, origin, size };
        },
        writeBuffer: (_buffer: unknown, _at: number, [brightness]: Float32Array) => { this.brightness = brightness; },
        submit: () => undefined,
      },
    };
  }
}
