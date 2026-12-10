/**
 * Clue Generator
 * Slitherlink Generator
 *
 * 根據已生成的封閉迴路計算格子線索，
 * 再依照指定密度隨機移除線索。
 *
 * 唯一解判定由外部注入的 isUnique callback 負責，
 * 不會將搜尋超時或未完成誤判為唯一解。
 */

import {
  DENSITY_CONFIG,
  GENERATION_CONFIG
} from "../config.js";

export class ClueGenerator {
  constructor(board, edgeManager, options = {}) {
    if (!board || !edgeManager) {
      throw new TypeError(
        "Board and EdgeManager are required."
      );
    }

    this.board = board;
    this.edgeManager = edgeManager;

    this.options = {
      density:
        options.density ??
        DENSITY_CONFIG.DEFAULT,

      maxRemovalAttempts:
        options.maxRemovalAttempts ??
        GENERATION_CONFIG.MAX_CLUE_REMOVAL_ATTEMPTS,

      seed:
        options.seed ??
        null
    };

    if (!DENSITY_CONFIG.PROFILES[this.options.density]) {
      throw new RangeError(
        `Invalid clue density: ${this.options.density}`
      );
    }

    if (
      !Number.isInteger(this.options.maxRemovalAttempts) ||
      this.options.maxRemovalAttempts < 0
    ) {
      throw new RangeError(
        "maxRemovalAttempts must be a non-negative integer."
      );
    }

    this.random = this.options.seed === null
      ? Math.random
      : createRandom(this.options.seed);

    this.statistics = this.createStatistics();
    this.lastResult = null;
  }

  createStatistics() {
    return {
      totalCells: this.board.width * this.board.height,
      initialClues: 0,
      finalClues: 0,
      removalAttempts: 0,
      successfulRemovals: 0,
      rejectedRemovals: 0,
      uniquenessChecks: 0
    };
  }

  /**
   * 計算每個格子四條邊中的 ON 邊數量。
   */
  calculateClues() {
    const clues = new Array(
      this.board.width * this.board.height
    );

    for (
      let y = 0;
      y < this.board.height;
      y++
    ) {
      for (
        let x = 0;
        x < this.board.width;
        x++
      ) {
        const edges =
          this.edgeManager.getCellEdges(x, y);

        if (!Array.isArray(edges) || edges.length !== 4) {
          throw new Error(
            `Invalid edge data for cell (${x}, ${y}).`
          );
        }

        let count = 0;

        for (const edge of edges) {
          const state =
            this.edgeManager.getState(edge);

          if (state !== 0 && state !== 1) {
            throw new Error(
              `Loop is incomplete at edge ${edge}.`
            );
          }

          if (state === 1) {
            count++;
          }
        }

        clues[y * this.board.width + x] = count;
      }
    }

    return clues;
  }

  /**
   * 建立二維線索矩陣。
   */
  toMatrix(clues) {
    const matrix = [];

    for (
      let y = 0;
      y < this.board.height;
      y++
    ) {
      matrix.push(
        clues.slice(
          y * this.board.width,
          (y + 1) * this.board.width
        )
      );
    }

    return matrix;
  }

  /**
   * 建立隨機移除順序。
   */
  createRemovalOrder() {
    const order = Array.from(
      { length: this.board.width * this.board.height },
      (_, index) => index
    );

    return shuffle(order, this.random);
  }

  /**
   * 計算指定密度的目標保留線索數。
   */
  calculateTargetClues(totalCells) {
    const profile =
      DENSITY_CONFIG.PROFILES[this.options.density];

    return Math.ceil(
      totalCells * profile.RETAINED_RATIO
    );
  }

  /**
   * 將線索寫入棋盤。
   */
  applyClues(clues) {
    if (
      !Array.isArray(clues) ||
      clues.length !== this.board.width * this.board.height
    ) {
      throw new RangeError("Invalid clue array.");
    }

    for (let index = 0; index < clues.length; index++) {
      this.board.setClueByIndex(
        index,
        clues[index]
      );
    }

    return this.board;
  }

  /**
   * 驗證線索陣列格式。
   */
  validateClues(clues) {
    const expectedLength =
      this.board.width * this.board.height;

    if (
      !Array.isArray(clues) ||
      clues.length !== expectedLength
    ) {
      return {
        valid: false,
        reason: "INVALID_CLUE_ARRAY"
      };
    }

    for (let index = 0; index < clues.length; index++) {
      const clue = clues[index];

      if (
        clue !== -1 &&
        (
          !Number.isInteger(clue) ||
          clue < 0 ||
          clue > 4
        )
      ) {
        return {
          valid: false,
          reason: "INVALID_CLUE_VALUE",
          index
        };
      }
    }

    return {
      valid: true,
      reason: null
    };
  }

  /**
   * 隨機移除線索，並逐次確認唯一解。
   *
   * isUnique 必須回傳：
   * - true：已完整確認恰好一解
   * - false：已確認不是唯一解
   *
   * 若搜尋未完成，應由 callback 拋出錯誤，
   * 不得回傳 true。
   */
  async removeClues(clues, options = {}) {
    const isUnique = options.isUnique;

    if (typeof isUnique !== "function") {
      throw new TypeError(
        "A uniqueness-check callback is required."
      );
    }

    const workingClues = [...clues];

    const targetClues =
      this.calculateTargetClues(workingClues.length);

    let remainingClues = workingClues.filter(
      clue => clue !== -1
    ).length;

    const removalOrder =
      this.createRemovalOrder();

    let attempts = 0;

    for (const index of removalOrder) {
      if (remainingClues <= targetClues) {
        break;
      }

      if (
        attempts >= this.options.maxRemovalAttempts
      ) {
        break;
      }

      if (workingClues[index] === -1) {
        continue;
      }

      attempts++;

      const originalClue = workingClues[index];

      workingClues[index] = -1;

      this.applyClues(workingClues);

      let unique;

      try {
        this.statistics.uniquenessChecks++;

        unique = await isUnique(
          this.toMatrix(workingClues)
        );
      } catch (error) {
        workingClues[index] = originalClue;
        this.applyClues(workingClues);

        throw error;
      }

      if (unique === true) {
        remainingClues--;
        this.statistics.successfulRemovals++;
      } else if (unique === false) {
        workingClues[index] = originalClue;
        this.applyClues(workingClues);

        this.statistics.rejectedRemovals++;
      } else {
        workingClues[index] = originalClue;
        this.applyClues(workingClues);

        throw new Error(
          "Uniqueness checker returned an invalid result."
        );
      }

      this.statistics.removalAttempts++;
    }

    this.statistics.finalClues = remainingClues;

    return {
      clues: workingClues,
      matrix: this.toMatrix(workingClues),

      targetClues,
      actualClues: remainingClues,

      targetReached:
        remainingClues <= targetClues,

      statistics: {
        ...this.statistics
      }
    };
  }

  /**
   * 生成完整線索與唯一解題目。
   */
  async generate(options = {}) {
    this.statistics = this.createStatistics();
    this.lastResult = null;

    const originalClues = this.calculateClues();

    const validation =
      this.validateClues(originalClues);

    if (!validation.valid) {
      throw new Error(
        `Invalid generated clues: ${validation.reason}`
      );
    }

    this.statistics.initialClues =
      originalClues.length;

    const removalResult = await this.removeClues(
      originalClues,
      options
    );

    this.applyClues(removalResult.clues);

    this.lastResult = {
      success: true,

      width: this.board.width,
      height: this.board.height,

      density: this.options.density,

      clues: [...removalResult.clues],

      matrix: removalResult.matrix.map(
        row => [...row]
      ),

      targetClues: removalResult.targetClues,
      actualClues: removalResult.actualClues,

      targetReached: removalResult.targetReached,

      statistics: {
        ...this.statistics
      }
    };

    return this.getResult();
  }

  /**
   * 取得最近一次生成結果。
   */
  getResult() {
    if (!this.lastResult) {
      return null;
    }

    return {
      ...this.lastResult,

      clues: [...this.lastResult.clues],

      matrix: this.lastResult.matrix.map(
        row => [...row]
      ),

      statistics: {
        ...this.lastResult.statistics
      }
    };
  }

  /**
   * 修改密度設定。
   */
  setDensity(density) {
    if (!DENSITY_CONFIG.PROFILES[density]) {
      throw new RangeError(
        `Invalid clue density: ${density}`
      );
    }

    this.options.density = density;

    return this;
  }

  /**
   * 修改隨機種子。
   */
  setSeed(seed) {
    if (
      seed !== null &&
      (
        !Number.isInteger(seed) ||
        seed < 1 ||
        seed > 0xFFFFFFFF
      )
    ) {
      throw new RangeError("Invalid random seed.");
    }

    this.options.seed = seed;

    this.random = seed === null
      ? Math.random
      : createRandom(seed);

    return this;
  }
}

/**
 * Mulberry32 偽隨機數產生器。
 */
function createRandom(seed) {
  let state = seed >>> 0;

  return function random() {
    state += 0x6D2B79F5;

    let value = state;

    value = Math.imul(
      value ^ (value >>> 15),
      value | 1
    );

    value ^= value + Math.imul(
      value ^ (value >>> 7),
      value | 61
    );

    return (
      ((value ^ (value >>> 14)) >>> 0) /
      4294967296
    );
  };
}

/**
 * Fisher-Yates 洗牌。
 */
function shuffle(array, random) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));

    [array[i], array[j]] = [
      array[j],
      array[i]
    ];
  }

  return array;
}

/**
 * 建立線索生成器。
 */
export function createClueGenerator(
  board,
  edgeManager,
  options = {}
) {
  return new ClueGenerator(
    board,
    edgeManager,
    options
  );
}

/**
 * 直接生成線索。
 *
 * 必須提供 isUnique callback。
 */
export async function generateClues(
  board,
  edgeManager,
  options = {}
) {
  const generator = new ClueGenerator(
    board,
    edgeManager,
    options
  );

  return generator.generate({
    isUnique: options.isUnique
  });
}
