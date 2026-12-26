/** What a worker of `HexView` runs. Import it for that alone, in a file of your own for a worker, where the bundler does not find it by itself. */
import { ChunkPainter, picturesOf, type Answer, type News, type Question } from './chunk-painter.js';

const painter = new ChunkPainter();

self.onmessage = ({ data }: MessageEvent<News | Question>) => {
  try {
    if (data.kind === 'map' || data.kind === 'regions') return painter.hear(data);
    const answer = answerAtOnce(data);
    const parts = answer.kind === 'chunk' ? [...answer.parts.values()] : [];
    self.postMessage(answer, { transfer: parts.flatMap(picturesOf).map(({ data: { buffer } }) => buffer) });
  } catch (error) {
    self.postMessage({ kind: 'failed', error });
  }
};

function answerAtOnce(question: Question): Answer {
  const steps = painter.answer(question);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
