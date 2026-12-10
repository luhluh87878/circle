/**
 * Randomized Loop Generator
 * Slitherlink Generator
 *
 * 在棋盤頂點構成的網格圖中搜尋隨機簡單封閉迴路。
 *
 * 保證：
 * 1. 迴路至少包含四條邊。
 * 2. 不重複經過頂點。
 * 3. 每個迴路頂點恰好連接兩條 ON 邊。
 * 4. 所有非迴路邊設定為 OFF。
 * 5. 迴路不會自交或分裂成多個封閉分量。
 */

import {
  EDGE_CONFIG,
  GENERATION_CONFIG
} from "../config.js";

const UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
const OFF = EDGE_CONFIG.STATES.OFF;
const ON = EDGE_CONFIG.STATES.ON;

const DEFAULT_MAX_ATTEMPTS =
  GENERATION_CONFIG.MAX_LOOP_ATTEMPTS;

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

export class LoopGenerator {
  constructor(board, edgeManager, options = {}) {
    if (!board || !edgeManager) {
      throw new TypeError(
        "Board and EdgeManager are required."
      );
    }

    this.board = board;
    this.edgeManager = edgeManager;

    this.options = {
      maxAttempts:
        options.maxAttempts ??
        DEFAULT_MAX_ATTEMPTS,

      seed:
        options.seed ??
        null,

      maxSearchNodes:
        options.maxSearchNodes ??
        board.vertexCount * 20,

      randomizeStart:
        options.randomizeStart ?? true
    };

    if (
      !Number.isInteger(this.options.maxAttempts) ||
      this.options.maxAttempts < 1
    ) {
      throw new RangeError(
        "maxAttempts must be a positive integer."
      );
    }

    if (
      !Number.isInteger(this.options.maxSearchNodes) ||
      this.options.maxSearchNodes < 1
    ) {
      throw new RangeError(
        "maxSearchNodes must be a positive integer."
      );
    }

    this.random = this.options.seed === null
      ? Math.random
      : createRandom(this.options.seed);

    this.edgeLookup = new Map();

    this.statistics = {
      attempts: 0,
      searchNodes: 0,
      backtracks: 0,
      elapsedMs: 0
    };

    this.lastResult = null;

    this.buildEdgeLookup();
  }

  /**
   * 建立頂點座標到邊索引的查找表。
   *
   * 水平邊使用：
   * H:x:y
   *
   * 垂直邊使用：
   * V:x:y
   */
  buildEdgeLookup() {
    this.edgeLookup.clear();

    for (
      let edge = 0;
      edge < this.edgeManager.edgeCount;
      edge++
    ) {
      const coordinates =
        this.edgeManager.getEdgeCoordinates(edge);

      const { x, y, orientation } = coordinates;

      if (
        !Number.isInteger(x) ||
        !Number.isInteger(y)
      ) {
        throw new Error(
          `Invalid coordinates for edge ${edge}.`
        );
      }

      if (
        orientation !== "horizontal" &&
        orientation !== "vertical"
      ) {
        throw new Error(
          `Invalid orientation for edge ${edge}.`
        );
      }

      const key = this.edgeKey(
        orientation,
        x,
        y
      );

      if (this.edgeLookup.has(key)) {
        throw new Error(
          `Duplicate edge coordinates: ${key}.`
        );
      }

      this.edgeLookup.set(key, edge);
    }
  }

  edgeKey(orientation, x, y) {
    const prefix =
      orientation === "horizontal" ? "H" : "V";

    return `${prefix}:${x}:${y}`;
  }

  /**
   * 根據兩個相鄰頂點取得邊索引。
   */
  getEdgeBetween(a, b) {
    const pointA =
      this.board.vertexCoordinates(a);

    const pointB =
      this.board.vertexCoordinates(b);

    const dx = pointB.x - pointA.x;
    const dy = pointB.y - pointA.y;

    if (
      Math.abs(dx) + Math.abs(dy) !== 1
    ) {
      throw new Error(
        "Vertices are not orthogonally adjacent."
      );
    }

    let key;

    if (dx !== 0) {
      key = this.edgeKey(
        "horizontal",
        Math.min(pointA.x, pointB.x),
        pointA.y
      );
    } else {
      key = this.edgeKey(
        "vertical",
        pointA.x,
        Math.min(pointA.y, pointB.y)
      );
    }

    const edge = this.edgeLookup.get(key);

    if (edge === undefined) {
      throw new Error(
        `Cannot find edge between vertices ${a} and ${b}.`
      );
    }

    return edge;
  }

  /**
   * 取得指定頂點的合法相鄰頂點。
   */
  getNeighbors(vertex) {
    const neighbors =
      this.board.getVertexNeighbors(vertex);

    if (!Array.isArray(neighbors)) {
      throw new Error(
        "Invalid vertex neighbor data."
      );
    }

    return neighbors.slice();
  }

  /**
   * 隨機選擇起點。
   */
  selectStartVertex() {
    const vertexCount = this.board.vertexCount;

    if (vertexCount < 4) {
      throw new Error(
        "Board does not contain enough vertices."
      );
    }

    return Math.floor(
      this.random() * vertexCount
    );
  }

  /**
   * 搜尋一條不重複頂點的封閉路徑。
   *
   * 使用 DFS 搭配隨機鄰點順序。
   */
  findRandomCycle(startVertex) {
    const visited = new Uint8Array(
      this.board.vertexCount
    );

    const path = [startVertex];

    visited[startVertex] = 1;

    let searchNodes = 0;
    let cycle = null;

    const startPoint =
      this.board.vertexCoordinates(startVertex);

    const dfs = current => {
      if (
        searchNodes >= this.options.maxSearchNodes
      ) {
        return false;
      }

      searchNodes++;

      const neighbors = shuffle(
        this.getNeighbors(current),
        this.random
      );

      for (const next of neighbors) {
        if (
          !Number.isInteger(next) ||
          next < 0 ||
          next >= this.board.vertexCount
        ) {
          continue;
        }

        if (next === startVertex) {
          if (path.length < 4) {
            continue;
          }

          const currentPoint =
            this.board.vertexCoordinates(current);

          const distanceToStart =
            Math.abs(currentPoint.x - startPoint.x) +
            Math.abs(currentPoint.y - startPoint.y);

          if (distanceToStart !== 1) {
            continue;
          }

          cycle = [...path];

          return true;
        }

        if (visited[next]) {
          continue;
        }

        visited[next] = 1;
        path.push(next);

        if (dfs(next)) {
          return true;
        }

        path.pop();
        visited[next] = 0;

        this.statistics.backtracks++;
      }

      return false;
    };

    const found = dfs(startVertex);

    this.statistics.searchNodes += searchNodes;

    return found ? cycle : null;
  }

  /**
   * 將頂點路徑轉換成邊索引。
   */
  convertPathToEdges(path) {
    if (!Array.isArray(path) || path.length < 4) {
      throw new Error("Invalid loop path.");
    }

    const edges = [];

    for (let i = 0; i < path.length; i++) {
      const current = path[i];

      const next =
        path[(i + 1) % path.length];

      edges.push(
        this.getEdgeBetween(current, next)
      );
    }

    if (new Set(edges).size !== edges.length) {
      throw new Error(
        "Generated loop contains duplicate edges."
      );
    }

    return edges;
  }

  /**
   * 驗證頂點路徑是否為簡單封閉迴路。
   */
  validatePath(path) {
    if (!Array.isArray(path) || path.length < 4) {
      return {
        valid: false,
        reason: "LOOP_TOO_SHORT"
      };
    }

    if (
      new Set(path).size !== path.length
    ) {
      return {
        valid: false,
        reason: "DUPLICATE_VERTEX"
      };
    }

    const first = path[0];
    const last = path[path.length - 1];

    const firstPoint =
      this.board.vertexCoordinates(first);

    const lastPoint =
      this.board.vertexCoordinates(last);

    const closingDistance =
      Math.abs(firstPoint.x - lastPoint.x) +
      Math.abs(firstPoint.y - lastPoint.y);

    if (closingDistance !== 1) {
      return {
        valid: false,
        reason: "PATH_NOT_CLOSED"
      };
    }

    for (let i = 0; i < path.length; i++) {
      const current =
        this.board.vertexCoordinates(path[i]);

      const next =
        this.board.vertexCoordinates(
          path[(i + 1) % path.length]
        );

      const distance =
        Math.abs(current.x - next.x) +
        Math.abs(current.y - next.y);

      if (distance !== 1) {
        return {
          valid: false,
          reason: "NON_ADJACENT_VERTICES"
        };
      }
    }

    return {
      valid: true,
      reason: null
    };
  }

  /**
   * 將迴路寫入 EdgeManager。
   */
  applyLoop(edges) {
    const selectedEdges = new Set(edges);

    for (
      let edge = 0;
      edge < this.edgeManager.edgeCount;
      edge++
    ) {
      this.edgeManager.setState(
        edge,
        selectedEdges.has(edge) ? ON : OFF
      );
    }

    return this.edgeManager;
  }

  /**
   * 取得完整迴路資料。
   */
  createResult(path, edges) {
    return {
      success: true,

      seed: this.options.seed,

      path: [...path],

      edges: [...edges],

      edgeCount: edges.length,

      statistics: {
        ...this.statistics
      }
    };
  }

  /**
   * 生成隨機封閉迴路。
   */
  generate() {
    const startedAt = Date.now();

    this.statistics = {
      attempts: 0,
      searchNodes: 0,
      backtracks: 0,
      elapsedMs: 0
    };

    this.lastResult = null;

    const initialState = new Int8Array(
      this.edgeManager.states
    );

    try {
      for (
        let attempt = 0;
        attempt < this.options.maxAttempts;
        attempt++
      ) {
        this.statistics.attempts++;

        const startVertex =
          this.selectStartVertex();

        const path =
          this.findRandomCycle(startVertex);

        if (!path) {
          continue;
        }

        const pathValidation =
          this.validatePath(path);

        if (!pathValidation.valid) {
          continue;
        }

        let edges;

        try {
          edges = this.convertPathToEdges(path);
        } catch {
          continue;
        }

        this.applyLoop(edges);

        this.statistics.elapsedMs =
          Date.now() - startedAt;

        this.lastResult =
          this.createResult(path, edges);

        return this.getResult();
      }

      throw new Error(
        "Unable to generate a valid loop within the attempt limit."
      );
    } catch (error) {
      this.edgeManager.loadStates(initialState);

      this.statistics.elapsedMs =
        Date.now() - startedAt;

      this.lastResult = {
        success: false,
        seed: this.options.seed,
        path: [],
        edges: [],
        edgeCount: 0,
        error: error.message,
        statistics: {
          ...this.statistics
        }
      };

      throw error;
    }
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

      path: [...this.lastResult.path],

      edges: [...this.lastResult.edges],

      statistics: {
        ...this.lastResult.statistics
      }
    };
  }

  /**
   * 重新設定隨機種子。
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
 * 建立迴路生成器。
 */
export function createLoopGenerator(
  board,
  edgeManager,
  options = {}
) {
  return new LoopGenerator(
    board,
    edgeManager,
    options
  );
}

/**
 * 直接生成一條隨機封閉迴路。
 */
export function generateLoop(
  board,
  edgeManager,
  options = {}
) {
  const generator = new LoopGenerator(
    board,
    edgeManager,
    options
  );

  return generator.generate();
}
