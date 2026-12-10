/**
 * Data Converter
 * Slitherlink Generator
 *
 * 負責棋盤資料、邊資料與標準化題目資料之間的轉換。
 */

import { Board } from "./board.js";
import { EdgeManager } from "./edge-manager.js";
import { EDGE_CONFIG } from "../config.js";

const EDGE_UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
const EDGE_OFF = EDGE_CONFIG.STATES.OFF;
const EDGE_ON = EDGE_CONFIG.STATES.ON;

export class DataConverter {
  /**
   * 將棋盤與邊管理器轉換為完整題目資料。
   */
  static toPuzzle(board, edgeManager, metadata = {}) {
    DataConverter.assertBoard(board);
    DataConverter.assertEdgeManager(board, edgeManager);

    const clues = Array.from(board.clues);
    const solution = Array.from(edgeManager.states);

    DataConverter.validateClues(clues, board.cellCount);
    DataConverter.validateSolution(solution, edgeManager.edgeCount);

    return {
      width: board.width,
      height: board.height,
      clues,
      solution,
      metadata: {
        seed: metadata.seed ?? null,
        density: metadata.density ?? null,
        puzzleNumber: metadata.puzzleNumber ?? null,
        generatedAt: metadata.generatedAt ?? Date.now(),
        generatorVersion: metadata.generatorVersion ?? "1.0.0"
      }
    };
  }

  /**
   * 從題目資料建立棋盤。
   */
  static fromPuzzle(puzzle) {
    DataConverter.validatePuzzle(puzzle);

    const board = new Board(puzzle.width, puzzle.height);

    board.clues.set(puzzle.clues);

    return board;
  }

  /**
   * 從題目資料建立答案邊管理器。
   */
  static solutionToEdgeManager(puzzle) {
    DataConverter.validatePuzzle(puzzle);

    const board = new Board(puzzle.width, puzzle.height);
    const edgeManager = new EdgeManager(board);

    edgeManager.loadStates(puzzle.solution);

    return edgeManager;
  }

  /**
   * 將答案轉換為水平與垂直邊矩陣。
   *
   * horizontal[y][x]：
   * 連接 (x,y) 與 (x+1,y)。
   *
   * vertical[y][x]：
   * 連接 (x,y) 與 (x,y+1)。
   */
  static solutionToMatrices(puzzle) {
    DataConverter.validatePuzzle(puzzle);

    const board = new Board(puzzle.width, puzzle.height);
    const edgeManager = new EdgeManager(board);

    edgeManager.loadStates(puzzle.solution);

    const horizontal = Array.from(
      { length: puzzle.height + 1 },
      () => new Uint8Array(puzzle.width)
    );

    const vertical = Array.from(
      { length: puzzle.height },
      () => new Uint8Array(puzzle.width + 1)
    );

    for (let y = 0; y <= puzzle.height; y++) {
      for (let x = 0; x < puzzle.width; x++) {
        horizontal[y][x] =
          edgeManager.getState(
            edgeManager.horizontalIndex(x, y)
          ) === EDGE_ON ? 1 : 0;
      }
    }

    for (let y = 0; y < puzzle.height; y++) {
      for (let x = 0; x <= puzzle.width; x++) {
        vertical[y][x] =
          edgeManager.getState(
            edgeManager.verticalIndex(x, y)
          ) === EDGE_ON ? 1 : 0;
      }
    }

    return { horizontal, vertical };
  }

  /**
   * 從水平與垂直邊矩陣建立答案。
   */
  static matricesToSolution(width, height, matrices) {
    const board = new Board(width, height);

    if (
      !matrices ||
      !Array.isArray(matrices.horizontal) ||
      !Array.isArray(matrices.vertical)
    ) {
      throw new TypeError("Invalid edge matrices.");
    }

    if (
      matrices.horizontal.length !== height + 1 ||
      matrices.vertical.length !== height
    ) {
      throw new RangeError("Invalid edge matrix dimensions.");
    }

    const edgeManager = new EdgeManager(board);

    for (let y = 0; y <= height; y++) {
      if (
        matrices.horizontal[y].length !== width
      ) {
        throw new RangeError("Invalid horizontal matrix width.");
      }

      for (let x = 0; x < width; x++) {
        const value = matrices.horizontal[y][x];

        if (value !== 0 && value !== 1) {
          throw new RangeError("Invalid horizontal edge value.");
        }

        edgeManager.setState(
          edgeManager.horizontalIndex(x, y),
          value === 1 ? EDGE_ON : EDGE_OFF
        );
      }
    }

    for (let y = 0; y < height; y++) {
      if (
        matrices.vertical[y].length !== width + 1
      ) {
        throw new RangeError("Invalid vertical matrix width.");
      }

      for (let x = 0; x <= width; x++) {
        const value = matrices.vertical[y][x];

        if (value !== 0 && value !== 1) {
          throw new RangeError("Invalid vertical edge value.");
        }

        edgeManager.setState(
          edgeManager.verticalIndex(x, y),
          value === 1 ? EDGE_ON : EDGE_OFF
        );
      }
    }

    return Array.from(edgeManager.states);
  }

  /**
   * 將題目資料轉換為 Solver 使用的輸入格式。
   */
  static toSolverInput(puzzle) {
    DataConverter.validatePuzzle(puzzle);

    return {
      width: puzzle.width,
      height: puzzle.height,
      clues: new Int8Array(puzzle.clues),
      maxSolutions: 2
    };
  }

  /**
   * 將 Solver 結果轉換為標準答案格式。
   */
  static solverResultToSolution(result, width, height) {
    if (!result || typeof result !== "object") {
      throw new TypeError("Invalid solver result.");
    }

    const board = new Board(width, height);
    const edgeManager = new EdgeManager(board);

    const solution = result.solution ?? result.solutions?.[0];

    if (!solution) {
      throw new Error("Solver result does not contain a solution.");
    }

    if (solution.length !== edgeManager.edgeCount) {
      throw new RangeError("Invalid solver solution length.");
    }

    edgeManager.loadStates(solution);

    return Array.from(edgeManager.states);
  }

  /**
   * 將題目轉換為適合 Worker 傳輸的純資料。
   */
  static toWorkerData(puzzle) {
    DataConverter.validatePuzzle(puzzle);

    return {
      width: puzzle.width,
      height: puzzle.height,
      clues: Array.from(puzzle.clues),
      solution: puzzle.solution
        ? Array.from(puzzle.solution)
        : null,
      metadata: { ...puzzle.metadata }
    };
  }

  /**
   * 將 Worker 傳回的資料轉換為標準題目。
   */
  static fromWorkerData(data) {
    if (!data || typeof data !== "object") {
      throw new TypeError("Invalid worker data.");
    }

    const puzzle = {
      width: data.width,
      height: data.height,
      clues: Array.from(data.clues ?? []),
      solution: data.solution
        ? Array.from(data.solution)
        : null,
      metadata: {
        ...(data.metadata ?? {})
      }
    };

    DataConverter.validatePuzzle(puzzle);

    if (puzzle.solution) {
      DataConverter.validateSolution(
        puzzle.solution,
        (2 * puzzle.width * puzzle.height) +
          puzzle.width +
          puzzle.height
      );
    }

    return puzzle;
  }

  /**
   * 複製題目資料。
   */
  static clonePuzzle(puzzle) {
    DataConverter.validatePuzzle(puzzle);

    return {
      width: puzzle.width,
      height: puzzle.height,
      clues: Array.from(puzzle.clues),
      solution: puzzle.solution
        ? Array.from(puzzle.solution)
        : null,
      metadata: {
        ...puzzle.metadata
      }
    };
  }

  /**
   * 驗證題目資料結構。
   */
  static validatePuzzle(puzzle) {
    if (!puzzle || typeof puzzle !== "object") {
      throw new TypeError("Invalid puzzle object.");
    }

    const board = new Board(puzzle.width, puzzle.height);

    DataConverter.validateClues(
      puzzle.clues,
      board.cellCount
    );

    if (
      puzzle.solution !== undefined &&
      puzzle.solution !== null
    ) {
      DataConverter.validateSolution(
        puzzle.solution,
        board.edgeCount
      );
    }

    if (
      puzzle.metadata !== undefined &&
      (
        puzzle.metadata === null ||
        typeof puzzle.metadata !== "object" ||
        Array.isArray(puzzle.metadata)
      )
    ) {
      throw new TypeError("Invalid puzzle metadata.");
    }

    return true;
  }

  /**
   * 驗證線索陣列。
   */
  static validateClues(clues, expectedLength) {
    if (
      !Array.isArray(clues) &&
      !(clues instanceof Int8Array)
    ) {
      throw new TypeError("Clues must be an array.");
    }

    if (clues.length !== expectedLength) {
      throw new RangeError("Invalid clue array length.");
    }

    for (const clue of clues) {
      if (
        !Number.isInteger(clue) ||
        clue < -1 ||
        clue > 4
      ) {
        throw new RangeError("Invalid clue value.");
      }
    }

    return true;
  }

  /**
   * 驗證答案邊陣列。
   */
  static validateSolution(solution, expectedLength) {
    if (
      !Array.isArray(solution) &&
      !(solution instanceof Int8Array)
    ) {
      throw new TypeError("Solution must be an array.");
    }

    if (solution.length !== expectedLength) {
      throw new RangeError("Invalid solution array length.");
    }

    for (const state of solution) {
      if (
        state !== EDGE_UNKNOWN &&
        state !== EDGE_OFF &&
        state !== EDGE_ON
      ) {
        throw new RangeError("Invalid solution edge state.");
      }
    }

    return true;
  }

  /**
   * 驗證棋盤物件。
   */
  static assertBoard(board) {
    if (
      !board ||
      !Number.isInteger(board.width) ||
      !Number.isInteger(board.height) ||
      !board.clues ||
      board.clues.length !== board.width * board.height
    ) {
      throw new TypeError("Invalid board instance.");
    }
  }

  /**
   * 驗證邊管理器是否對應指定棋盤。
   */
  static assertEdgeManager(board, edgeManager) {
    const expectedEdgeCount =
      2 * board.width * board.height +
      board.width +
      board.height;

    if (
      !edgeManager ||
      edgeManager.width !== board.width ||
      edgeManager.height !== board.height ||
      edgeManager.edgeCount !== expectedEdgeCount ||
      !edgeManager.states ||
      edgeManager.states.length !== expectedEdgeCount
    ) {
      throw new TypeError(
        "EdgeManager does not match the supplied board."
      );
    }
  }
}

/**
 * 建立標準題目資料。
 */
export function createPuzzleData(board, edgeManager, metadata = {}) {
  return DataConverter.toPuzzle(
    board,
    edgeManager,
    metadata
  );
}

/**
 * 從題目資料建立棋盤。
 */
export function createBoardFromPuzzle(puzzle) {
  return DataConverter.fromPuzzle(puzzle);
}

/**
 * 從題目資料建立答案邊管理器。
 */
export function createSolutionFromPuzzle(puzzle) {
  return DataConverter.solutionToEdgeManager(puzzle);
}
