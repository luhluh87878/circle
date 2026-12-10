/**
 * Random Number Utilities
 * Slitherlink Generator
 *
 * 提供可重現的偽隨機數生成、種子管理與隨機化工具。
 */

import { RANDOM_CONFIG, validateSeed } from "../config.js";

/**
 * Mulberry32 偽隨機數生成器。
 * 相同種子會產生完全相同的隨機序列。
 */
export class Random {
  constructor(seed = null) {
    if (seed === null) {
      seed = this.generateSeed();
    }

    const validation = validateSeed(seed);

    if (!validation.valid) {
      throw new RangeError(
        `Invalid random seed: ${validation.errors.join(", ")}`
      );
    }

    this.seed = seed >>> 0;
    this.state = this.seed;
    this.generatedCount = 0;
  }

  /**
   * 產生新的隨機種子。
   */
  generateSeed() {
    const cryptoObject = globalThis.crypto;

    if (cryptoObject?.getRandomValues) {
      const values = new Uint32Array(1);
      cryptoObject.getRandomValues(values);

      return (
        (values[0] % RANDOM_CONFIG.MAX_SEED) + 1
      );
    }

    return (
      (Math.floor(Math.random() * RANDOM_CONFIG.MAX_SEED) % 
        RANDOM_CONFIG.MAX_SEED) + 1
    );
  }

  /**
   * 取得下一個 32 位元無號整數。
   */
  nextUint32() {
    let t = (this.state += 0x6D2B79F5);

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    this.generatedCount++;

    return (t ^ (t >>> 14)) >>> 0;
  }

  /**
   * 取得 [0, 1) 範圍內的浮點隨機數。
   */
  next() {
    return this.nextUint32() / 0x100000000;
  }

  /**
   * 取得指定範圍內的整數。
   * min 與 max 均包含在範圍內。
   */
  int(min, max) {
    if (
      !Number.isSafeInteger(min) ||
      !Number.isSafeInteger(max) ||
      min > max
    ) {
      throw new RangeError("Invalid integer range.");
    }

    const range = max - min + 1;

    if (range <= 0 || range > 0x100000000) {
      throw new RangeError("Integer range is too large.");
    }

    const limit = Math.floor(0x100000000 / range) * range;

    let value;

    do {
      value = this.nextUint32();
    } while (value >= limit);

    return min + (value % range);
  }

  /**
   * 取得指定範圍內的浮點隨機數。
   */
  float(min = 0, max = 1) {
    if (
      !Number.isFinite(min) ||
      !Number.isFinite(max) ||
      min > max
    ) {
      throw new RangeError("Invalid floating-point range.");
    }

    return min + this.next() * (max - min);
  }

  /**
   * 依照指定機率回傳布林值。
   */
  chance(probability) {
    if (
      !Number.isFinite(probability) ||
      probability < 0 ||
      probability > 1
    ) {
      throw new RangeError(
        "Probability must be between 0 and 1."
      );
    }

    return this.next() < probability;
  }

  /**
   * 從陣列中隨機選取一個元素。
   */
  pick(array) {
    if (!Array.isArray(array) || array.length === 0) {
      throw new RangeError("Cannot pick from an empty array.");
    }

    return array[this.int(0, array.length - 1)];
  }

  /**
   * 從陣列中隨機選取指定數量的不重複元素。
   */
  sample(array, count) {
    if (!Array.isArray(array)) {
      throw new TypeError("Expected an array.");
    }

    if (
      !Number.isSafeInteger(count) ||
      count < 0 ||
      count > array.length
    ) {
      throw new RangeError("Invalid sample count.");
    }

    const result = array.slice();

    for (let i = 0; i < count; i++) {
      const j = this.int(i, result.length - 1);

      [result[i], result[j]] = [result[j], result[i]];
    }

    return result.slice(0, count);
  }

  /**
   * 隨機打亂陣列。
   * 使用 Fisher-Yates Shuffle。
   */
  shuffle(array) {
    if (!Array.isArray(array)) {
      throw new TypeError("Expected an array.");
    }

    const result = array.slice();

    for (let i = result.length - 1; i > 0; i--) {
      const j = this.int(0, i);

      [result[i], result[j]] = [result[j], result[i]];
    }

    return result;
  }

  /**
   * 隨機排列方向。
   */
  shuffleDirections(directions) {
    return this.shuffle(directions);
  }

  /**
   * 從指定權重中選取索引。
   */
  weightedIndex(weights) {
    if (!Array.isArray(weights) || weights.length === 0) {
      throw new RangeError("Weights must be a non-empty array.");
    }

    let total = 0;

    for (const weight of weights) {
      if (!Number.isFinite(weight) || weight < 0) {
        throw new RangeError(
          "Weights must be finite non-negative numbers."
        );
      }

      total += weight;
    }

    if (total <= 0 || !Number.isFinite(total)) {
      throw new RangeError("Total weight must be greater than zero.");
    }

    let target = this.next() * total;

    for (let i = 0; i < weights.length; i++) {
      target -= weights[i];

      if (target < 0) {
        return i;
      }
    }

    return weights.length - 1;
  }

  /**
   * 從指定權重中選取元素。
   */
  weightedPick(items, weights) {
    if (
      !Array.isArray(items) ||
      !Array.isArray(weights) ||
      items.length !== weights.length ||
      items.length === 0
    ) {
      throw new RangeError("Items and weights must have equal non-zero lengths.");
    }

    return items[this.weightedIndex(weights)];
  }

  /**
   * 建立具有獨立種子的子隨機生成器。
   */
  fork() {
    let seed = this.nextUint32();

    if (seed === 0) {
      seed = 1;
    }

    return new Random(seed);
  }

  /**
   * 將目前隨機狀態保存為快照。
   */
  snapshot() {
    return {
      seed: this.seed,
      state: this.state >>> 0,
      generatedCount: this.generatedCount
    };
  }

  /**
   * 從快照還原隨機狀態。
   */
  restore(snapshot) {
    if (
      !snapshot ||
      !Number.isSafeInteger(snapshot.seed) ||
      !Number.isSafeInteger(snapshot.state) ||
      !Number.isSafeInteger(snapshot.generatedCount) ||
      snapshot.generatedCount < 0
    ) {
      throw new TypeError("Invalid random state snapshot.");
    }

    const validation = validateSeed(snapshot.seed);

    if (!validation.valid) {
      throw new RangeError("Invalid snapshot seed.");
    }

    this.seed = snapshot.seed >>> 0;
    this.state = snapshot.state >>> 0;
    this.generatedCount = snapshot.generatedCount;

    return this;
  }

  /**
   * 重設為初始種子狀態。
   */
  reset() {
    this.state = this.seed;
    this.generatedCount = 0;

    return this;
  }

  /**
   * 取得初始種子。
   */
  getSeed() {
    return this.seed;
  }

  /**
   * 取得已生成的隨機數量。
   */
  getGeneratedCount() {
    return this.generatedCount;
  }
}

/**
 * 建立隨機生成器。
 */
export function createRandom(seed = null) {
  return new Random(seed);
}

/**
 * 建立多個具有獨立種子的隨機生成器。
 */
export function createRandomInstances(count, seed = null) {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError("Count must be a positive integer.");
  }

  const master = new Random(seed);
  const instances = [];

  for (let i = 0; i < count; i++) {
    instances.push(master.fork());
  }

  return instances;
}

/**
 * 取得新的隨機種子。
 */
export function generateRandomSeed() {
  return new Random().getSeed();
}
