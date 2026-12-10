/**
 * Edge Manager
 * Slitherlink Generator
 *
 * 統一管理棋盤中的水平邊、垂直邊及其狀態。
 *
 * 邊狀態：
 * UNKNOWN = -1
 * OFF     =  0
 * ON      =  1
 */

import { EDGE_CONFIG } from "../config.js";

export class EdgeManager {
  constructor(board) {
    if (!board) {
      throw new TypeError("A valid board is required.");
    }

    this.board = board;

    this.width = board.width;
    this.height = board.height;

    this.horizontalEdgeCount = (this.height + 1) * this.width;
    this.verticalEdgeCount = this.height * (this.width + 1);

    this.edgeCount =
      this.horizontalEdgeCount + this.verticalEdgeCount;

    this.UNKNOWN = EDGE_CONFIG.STATES.UNKNOWN;
    this.OFF = EDGE_CONFIG.STATES.OFF;
    this.ON = EDGE_CONFIG.STATES.ON;

    this.states = new Int8Array(this.edgeCount);
    this.states.fill(this.UNKNOWN);

    this.resetStatistics();
  }

  /**
   * 水平邊索引。
   *
   * 水平邊位於兩個頂點之間：
   * H(x,y) 連接 (x,y) 與 (x+1,y)。
   */
  horizontalIndex(x, y) {
    this.assertHorizontalCoordinates(x, y);

    return y * this.width + x;
  }

  /**
   * 垂直邊索引。
   *
   * 垂直邊位於兩個頂點之間：
   * V(x,y) 連接 (x,y) 與 (x,y+1)。
   *
   * 垂直邊索引接在所有水平邊之後。
   */
  verticalIndex(x, y) {
    this.assertVerticalCoordinates(x, y);

    return (
      this.horizontalEdgeCount +
      y * (this.width + 1) +
      x
    );
  }

  /**
   * 取得水平邊索引。
   */
  getHorizontalIndex(x, y) {
    return this.horizontalIndex(x, y);
  }

  /**
   * 取得垂直邊索引。
   */
  getVerticalIndex(x, y) {
    return this.verticalIndex(x, y);
  }

  /**
   * 取得指定格子的四條邊。
   *
   * 順序：
   * 0：上
   * 1：右
   * 2：下
   * 3：左
   */
  getCellEdges(x, y) {
    this.assertCellCoordinates(x, y);

    return [
      this.horizontalIndex(x, y),
      this.verticalIndex(x + 1, y),
      this.horizontalIndex(x, y + 1),
      this.verticalIndex(x, y)
    ];
  }

  /**
   * 取得指定頂點相鄰的邊。
   *
   * 順序：
   * 0：上
   * 1：右
   * 2：下
   * 3：左
   *
   * 不存在的邊以 -1 表示。
   */
  getVertexEdges(x, y) {
    this.assertVertexCoordinates(x, y);

    return [
      y > 0
        ? this.verticalIndex(x, y - 1)
        : -1,

      x < this.width
        ? this.horizontalIndex(x, y)
        : -1,

      y < this.height
        ? this.verticalIndex(x, y)
        : -1,

      x > 0
        ? this.horizontalIndex(x - 1, y)
        : -1
    ];
  }

  /**
   * 取得邊的兩端頂點索引。
   */
  getEdgeVertices(edgeIndex) {
    this.assertEdgeIndex(edgeIndex);

    if (edgeIndex < this.horizontalEdgeCount) {
      const x = edgeIndex % this.width;
      const y = Math.floor(edgeIndex / this.width);

      return [
        this.board.vertexIndex(x, y),
        this.board.vertexIndex(x + 1, y)
      ];
    }

    const localIndex =
      edgeIndex - this.horizontalEdgeCount;

    const x = localIndex % (this.width + 1);
    const y = Math.floor(localIndex / (this.width + 1));

    return [
      this.board.vertexIndex(x, y),
      this.board.vertexIndex(x, y + 1)
    ];
  }

  /**
   * 取得邊的幾何資訊。
   */
  getEdgeCoordinates(edgeIndex) {
    this.assertEdgeIndex(edgeIndex);

    if (edgeIndex < this.horizontalEdgeCount) {
      const x = edgeIndex % this.width;
      const y = Math.floor(edgeIndex / this.width);

      return {
        type: "horizontal",
        x1: x,
        y1: y,
        x2: x + 1,
        y2: y
      };
    }

    const localIndex =
      edgeIndex - this.horizontalEdgeCount;

    const x = localIndex % (this.width + 1);
    const y = Math.floor(localIndex / (this.width + 1));

    return {
      type: "vertical",
      x1: x,
      y1: y,
      x2: x,
      y2: y + 1
    };
  }

  /**
   * 取得指定邊的狀態。
   */
  getState(edgeIndex) {
    this.assertEdgeIndex(edgeIndex);

    return this.states[edgeIndex];
  }

  /**
   * 設定指定邊的狀態。
   */
  setState(edgeIndex, state) {
    this.assertEdgeIndex(edgeIndex);
    this.assertState(state);

    const previousState = this.states[edgeIndex];

    if (previousState === state) {
      return false;
    }

    this.updateStatistics(previousState, state);
    this.states[edgeIndex] = state;

    return true;
  }

  /**
   * 將指定邊設為 ON。
   */
  setOn(edgeIndex) {
    return this.setState(edgeIndex, this.ON);
  }

  /**
   * 將指定邊設為 OFF。
   */
  setOff(edgeIndex) {
    return this.setState(edgeIndex, this.OFF);
  }

  /**
   * 將指定邊恢復為 UNKNOWN。
   */
  setUnknown(edgeIndex) {
    return this.setState(edgeIndex, this.UNKNOWN);
  }

  /**
   * 取得指定格子四條邊的狀態。
   */
  getCellEdgeStates(x, y) {
    return this.getCellEdges(x, y).map(
      edgeIndex => this.states[edgeIndex]
    );
  }

  /**
   * 取得指定格子的 ON 邊數量。
   */
  getCellOnCount(x, y) {
    const edges = this.getCellEdges(x, y);
    let count = 0;

    for (const edgeIndex of edges) {
      if (this.states[edgeIndex] === this.ON) {
        count++;
      }
    }

    return count;
  }

  /**
   * 取得指定格子的 UNKNOWN 邊數量。
   */
  getCellUnknownCount(x, y) {
    const edges = this.getCellEdges(x, y);
    let count = 0;

    for (const edgeIndex of edges) {
      if (this.states[edgeIndex] === this.UNKNOWN) {
        count++;
      }
    }

    return count;
  }

  /**
   * 取得指定頂點的 ON 邊數量。
   */
  getVertexOnCount(x, y) {
    const edges = this.getVertexEdges(x, y);
    let count = 0;

    for (const edgeIndex of edges) {
      if (
        edgeIndex !== -1 &&
        this.states[edgeIndex] === this.ON
      ) {
        count++;
      }
    }

    return count;
  }

  /**
   * 取得指定頂點的 UNKNOWN 邊數量。
   */
  getVertexUnknownCount(x, y) {
    const edges = this.getVertexEdges(x, y);
    let count = 0;

    for (const edgeIndex of edges) {
      if (
        edgeIndex !== -1 &&
        this.states[edgeIndex] === this.UNKNOWN
      ) {
        count++;
      }
    }

    return count;
  }

  /**
   * 取得指定格子相鄰的有效邊索引。
   */
  getCellEdgesByIndex(cellIndex) {
    this.assertCellIndex(cellIndex);

    const x = cellIndex % this.width;
    const y = Math.floor(cellIndex / this.width);

    return this.getCellEdges(x, y);
  }

  /**
   * 取得所有 ON 邊。
   */
  getOnEdges() {
    const result = [];

    for (let i = 0; i < this.edgeCount; i++) {
      if (this.states[i] === this.ON) {
        result.push(i);
      }
    }

    return result;
  }

  /**
   * 取得所有 OFF 邊。
   */
  getOffEdges() {
    const result = [];

    for (let i = 0; i < this.edgeCount; i++) {
      if (this.states[i] === this.OFF) {
        result.push(i);
      }
    }

    return result;
  }

  /**
   * 取得所有 UNKNOWN 邊。
   */
  getUnknownEdges() {
    const result = [];

    for (let i = 0; i < this.edgeCount; i++) {
      if (this.states[i] === this.UNKNOWN) {
        result.push(i);
      }
    }

    return result;
  }

  /**
   * 取得目前邊狀態的統計資料。
   */
  getStatistics() {
    return {
      on: this.onCount,
      off: this.offCount,
      unknown: this.unknownCount,
      total: this.edgeCount
    };
  }

  /**
   * 重設所有邊。
   */
  reset() {
    this.states.fill(this.UNKNOWN);
    this.resetStatistics();

    return this;
  }

  /**
   * 載入完整邊狀態。
   */
  loadStates(states) {
    if (
      !states ||
      states.length !== this.edgeCount
    ) {
      throw new RangeError("Invalid edge state array length.");
    }

    const nextStates = new Int8Array(this.edgeCount);

    let onCount = 0;
    let offCount = 0;
    let unknownCount = 0;

    for (let i = 0; i < this.edgeCount; i++) {
      const state = states[i];

      this.assertState(state);

      nextStates[i] = state;

      if (state === this.ON) {
        onCount++;
      } else if (state === this.OFF) {
        offCount++;
      } else {
        unknownCount++;
      }
    }

    this.states.set(nextStates);

    this.onCount = onCount;
    this.offCount = offCount;
    this.unknownCount = unknownCount;

    return this;
  }

  /**
   * 複製目前邊管理器。
   */
  clone() {
    const manager = new EdgeManager(this.board);

    manager.loadStates(this.states);

    return manager;
  }

  /**
   * 更新狀態統計。
   */
  updateStatistics(previousState, nextState) {
    if (previousState === this.ON) {
      this.onCount--;
    } else if (previousState === this.OFF) {
      this.offCount--;
    } else {
      this.unknownCount--;
    }

    if (nextState === this.ON) {
      this.onCount++;
    } else if (nextState === this.OFF) {
      this.offCount++;
    } else {
      this.unknownCount++;
    }
  }

  /**
   * 初始化統計資料。
   */
  resetStatistics() {
    this.onCount = 0;
    this.offCount = 0;
    this.unknownCount = this.edgeCount;
  }

  /**
   * 驗證邊狀態。
   */
  assertState(state) {
    if (
      state !== this.UNKNOWN &&
      state !== this.OFF &&
      state !== this.ON
    ) {
      throw new RangeError(`Invalid edge state: ${state}.`);
    }
  }

  /**
   * 驗證邊索引。
   */
  assertEdgeIndex(index) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.edgeCount
    ) {
      throw new RangeError(`Invalid edge index: ${index}.`);
    }
  }

  /**
   * 驗證格子座標。
   */
  assertCellCoordinates(x, y) {
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      x >= this.width ||
      y >= this.height
    ) {
      throw new RangeError(
        `Invalid cell coordinates: (${x}, ${y}).`
      );
    }
  }

  /**
   * 驗證頂點座標。
   */
  assertVertexCoordinates(x, y) {
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      x > this.width ||
      y > this.height
    ) {
      throw new RangeError(
        `Invalid vertex coordinates: (${x}, ${y}).`
      );
    }
  }

  /**
   * 驗證水平邊座標。
   */
  assertHorizontalCoordinates(x, y) {
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      x >= this.width ||
      y > this.height
    ) {
      throw new RangeError(
        `Invalid horizontal edge coordinates: (${x}, ${y}).`
      );
    }
  }

  /**
   * 驗證垂直邊座標。
   */
  assertVerticalCoordinates(x, y) {
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      x > this.width ||
      y >= this.height
    ) {
      throw new RangeError(
        `Invalid vertical edge coordinates: (${x}, ${y}).`
      );
    }
  }

  /**
   * 驗證格子索引。
   */
  assertCellIndex(index) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.board.cellCount
    ) {
      throw new RangeError(`Invalid cell index: ${index}.`);
    }
  }
}

/**
 * 建立邊管理器。
 */
export function createEdgeManager(board) {
  return new EdgeManager(board);
}
