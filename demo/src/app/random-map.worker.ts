/// <reference lib="webworker" />
import { randomMapOf, type RandomSettings } from './random-map';

addEventListener('message', ({ data }: MessageEvent<RandomSettings>) => postMessage(randomMapOf(data)));
