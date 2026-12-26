import type { PixelBox } from './hex-scene.js';

/** Draws lights on a canvas so that they are brighter than white on a screen that can show it. */
export interface LightPainter {
  /** The most pixels a picture can have along a side. */
  readonly mostAlong: number;
  /** Resolves once nothing it draws shows any more; another one can. */
  readonly lost: Promise<unknown>;
  /** Shows `lights`, `brightness` times as bright as they are; what is not in `box` of them is as it was the last time. */
  paint(lights: HTMLCanvasElement, brightness: number, box?: PixelBox): void;
  /** Empties the canvas, and gives the memory back that what it shows takes. */
  clear(): void;
}

/** Bits that WebGPU fixes; the names for them are only there in a browser that has it. */
const TEXTURE = { copyTo: 0x02, read: 0x04, drawOn: 0x10 } as const;
const BUFFER = { copyTo: 0x08, uniform: 0x40 } as const;
const FORMAT = 'rgba16float';

/**
 * Adds to what lies under the canvas how much brighter each light is than its own colour, which is there already. As the colours are more than their alpha, the browser
 * adds them and hides next to nothing; the specification leaves open what it does with those. With an alpha of 0 Chrome shows none of it on an HDR screen.
 */
const SHADER = `
@group(0) @binding(0) var lights: texture_2d<f32>;
@group(0) @binding(1) var<uniform> brightness: vec4f;

@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}

fn linear(color: vec3f) -> vec3f {
  return select(pow((color + 0.055) / 1.055, vec3f(2.4)), color / 12.92, color <= vec3f(0.04045));
}

fn encoded(color: vec3f) -> vec3f {
  return select(1.055 * pow(color, vec3f(1.0 / 2.4)) - 0.055, color * 12.92, color <= vec3f(0.0031308));
}

@fragment fn light(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let own = textureLoad(lights, vec2i(at.xy), 0);
  let added = encoded(brightness.x * linear(own.rgb)) - own.rgb;
  return vec4f(added * pow(own.a, 1.4), select(0.0, 0.004, own.a > 0.0));
}
`;

/** What all canvases of the page draw with. */
interface Gpu {
  readonly device: GPUDevice;
  readonly mostAlong: number;
  readonly pipeline: GPURenderPipeline;
  readonly brightness: GPUBuffer;
}

let shared: Promise<Gpu | null> | null = null;

async function gpuOf(): Promise<Gpu | null> {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) return null;
  const { maxTextureDimension2D: mostAlong } = adapter.limits;
  const device = await adapter.requestDevice({ requiredLimits: { maxTextureDimension2D: mostAlong } });
  const module = device.createShaderModule({ code: SHADER });
  const pipeline = device.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: FORMAT }] } });
  return { device, mostAlong, pipeline, brightness: device.createBuffer({ size: 16, usage: BUFFER.uniform | BUFFER.copyTo }) };
}

/** What makes the painter of a canvas, null for one that the browser shows in standard range alone; null where there is no WebGPU to paint with. */
export async function lightPainters(): Promise<((canvas: HTMLCanvasElement) => LightPainter | null) | null> {
  const asked = shared ??= gpuOf().catch(() => null);
  const forget = () => {
    if (shared === asked) shared = null;
  };
  const gpu = await asked;
  if (!gpu) {
    forget();
    return null;
  }
  void gpu.device.lost.then(forget);
  return canvas => painterOf(canvas, gpu);
}

function painterOf(canvas: HTMLCanvasElement, { device, mostAlong, pipeline, brightness: buffer }: Gpu): LightPainter | null {
  // The types of the browser that TypeScript 6 brings know the context, but not that this gives it.
  const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
  if (!context) return null;
  const configure = () => context.configure({ device, format: FORMAT, colorSpace: 'srgb', alphaMode: 'premultiplied', toneMapping: { mode: 'extended' } });
  configure();
  // A browser that does not know the mode takes it without a word, and leaves it out here.
  const isExtended = context.getConfiguration?.()?.toneMapping?.mode === 'extended';
  context.unconfigure();
  if (!isExtended) return null;

  /** The lights on the graphics card; null while the canvas is empty. */
  let copy: { readonly texture: GPUTexture; readonly bindings: GPUBindGroup } | null = null;
  const clear = () => {
    copy?.texture.destroy();
    copy = null;
    context.unconfigure();
  };
  return {
    mostAlong,
    lost: device.lost,
    clear,
    paint: (lights, brightness, box) => {
      const { width, height } = lights;
      let part = box;
      if (copy?.texture.width !== width || copy.texture.height !== height) {
        clear();
        [canvas.width, canvas.height] = [width, height];
        configure();
        const texture = device.createTexture({ size: [width, height], format: 'rgba8unorm', usage: TEXTURE.read | TEXTURE.copyTo | TEXTURE.drawOn });
        copy = { texture, bindings: device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: texture.createView() }, { binding: 1, resource: { buffer } }] }) };
        part = undefined;
      }
      const { left, top, right, bottom } = part ?? { left: 0, top: 0, right: width, bottom: height };
      const origin = [left, top];
      device.queue.copyExternalImageToTexture({ source: lights, origin }, { texture: copy.texture, origin }, [right - left, bottom - top]);
      device.queue.writeBuffer(buffer, 0, Float32Array.of(brightness, 0, 0, 0));
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, copy.bindings);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
  };
}
