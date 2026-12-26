import type { AnimationPointsResult } from "../narrative/animation-points";
import type {
  ChainWorkerRequest,
  ChainWorkerResponse,
} from "./animation-chain.worker";

let sharedWorker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<
  number,
  {
    resolve: (value: AnimationPointsResult) => void;
    reject: (reason: unknown) => void;
  }
>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker !== "function") return null;
  if (sharedWorker) return sharedWorker;
  try {
    const worker = new Worker(
      new URL("./animation-chain.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.addEventListener(
      "message",
      (event: MessageEvent<ChainWorkerResponse>) => {
        const entry = pending.get(event.data.id);
        if (!entry) return;
        pending.delete(event.data.id);
        if (event.data.result) entry.resolve(event.data.result);
        else entry.reject(new Error(event.data.error ?? "Worker build failed"));
      },
    );
    worker.addEventListener("error", (event) => {
      workerFailed = true;
      sharedWorker = null;
      for (const entry of pending.values()) entry.reject(event);
      pending.clear();
    });
    sharedWorker = worker;
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

/**
 * Runs `buildAnimationChain` in the shared module Worker when supported.
 * Returns null if Workers are unavailable (e.g. jsdom) so the caller can fall
 * back to synchronous building.
 */
export function buildAnimationChainInWorker(
  readThrough: string | null,
): Promise<AnimationPointsResult> | null {
  const worker = getWorker();
  if (!worker) return null;
  const id = nextId++;
  return new Promise<AnimationPointsResult>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const request: ChainWorkerRequest = { id, readThrough };
    worker.postMessage(request);
  });
}
