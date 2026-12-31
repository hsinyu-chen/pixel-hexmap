/// <reference lib="webworker" />
import { NearWork, type NearQuestion, type NearReply } from './near-work';

const work = new NearWork();

addEventListener('message', ({ data }: MessageEvent<NearQuestion>) => {
  work.answer(data).then(
    answer => postMessage({ answer } satisfies NearReply, answer instanceof Uint16Array ? [answer.buffer] : []),
    (error: unknown) => postMessage({ error } satisfies NearReply),
  );
});
