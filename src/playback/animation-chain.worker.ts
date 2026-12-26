import {
  buildAnimationChain,
  type AnimationPointsResult,
  type PositionPc,
} from "../narrative/animation-points";
import { narrativeCorpus } from "../narrative/runtime";
import { nearbySystems } from "../domain/data";

/**
 * ADR-0045 task 9 (GEAB0E note): builds the Read-through animation chain off
 * the main thread so first Play on coarse-pointer / phone devices and the
 * desktop idle build do not stall frames.
 */

export interface ChainWorkerRequest {
  id: number;
  readThrough: string | null;
}

export interface ChainWorkerResponse {
  id: number;
  result?: AnimationPointsResult;
  error?: string;
}

const positions = new Map<string, PositionPc>(
  (nearbySystems?.systems ?? []).map((system) => [
    system.id,
    {
      x: system.position_pc.xg,
      y: system.position_pc.yg,
      z: system.position_pc.zg,
    },
  ]),
);

self.addEventListener("message", (event: MessageEvent<ChainWorkerRequest>) => {
  const { id, readThrough } = event.data;
  try {
    if (!narrativeCorpus) throw new Error("Narrative corpus unavailable.");
    const result = buildAnimationChain(narrativeCorpus, readThrough, {
      positions,
    });
    const response: ChainWorkerResponse = { id, result };
    self.postMessage(response);
  } catch (error) {
    const response: ChainWorkerResponse = {
      id,
      error: error instanceof Error ? error.message : String(error),
    };
    self.postMessage(response);
  }
});
