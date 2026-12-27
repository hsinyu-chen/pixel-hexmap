/** What a worker of `HexView` runs. Import it for that alone, in a file of your own for a worker, where the bundler does not find it by itself. */
import { picturesOf, type Answer } from './chunk-painter.js';
import { ViewPainters, type Errand } from './paint-shop.js';

const painters = new ViewPainters();

self.onmessage = ({ data }: MessageEvent<Errand>) => {
  try {
    const steps = painters.take(data);
    if (!steps) return;
    const answer = lastOf(steps);
    const parts = answer.kind === 'chunk' ? [...answer.parts.values()] : [];
    self.postMessage(answer, { transfer: parts.flatMap(picturesOf).map(({ data: { buffer } }) => buffer) });
  } catch (error) {
    self.postMessage({ kind: 'failed', error });
  }
};

function lastOf(steps: Generator<void, Answer>): Answer {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
