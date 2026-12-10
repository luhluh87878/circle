/**
 * Board Data Structure
 * Slitherlink Generator
 *
 * 管理數迴棋盤的尺寸、格子、頂點與基本座標轉換。
 */

import { validateBoardSize } from "../config.js";

export class Board {
  constructor(width, height) {
    const validation = validateBoardSize(width, height);

    if (!validation.valid) {
      throw new RangeError(
        `Invalid board size: ${validation.errors.join(", ")}`
      );
    }

    this.width = width;
    this.height = height;

    this.cellCount = width * height;
    this.vertexWidth = width + 1;
    this.vertexHeight = height + 1;
    this.vertexCount = this.vertexWidth * this.vertexHeight;

    this.horizontalEdgeCount = (height + 1) * width;
    this.verticalEdgeCount = height * (width + 1);
    this.edgeCount =
      this.horizontalEdgeCount + this.verticalEdgeCount;

    this.clues = new Int8Array(this.cellCount);
    this.clues.fill(-1);

    this.reset();
  }

  /**
   * 清除棋盤上的所有線索與邊狀態。
   */
  reset() {
    this.clues.fill(-1);

    this.cells = new Uint8Array(this.cellCount);
    this.vertices = new Uint8Array(this.vertexCount);
    this.edges = new Int8Array(this.edgeCount);

    this.edges.fill(-1);

    return this;
  }

  /**
   * 將格子座標轉換為一維索引。
   */
  cellIndex(x, y) {
    this.assertCellCoordinates(x, y);
    return y * this.width + x;
  }

  /**
   * 將頂點座標轉換為一維索引。
   */
  vertexIndex(x, y) {
    this.assertVertexCoordinates(x, y);
    return y * this.vertexWidth + x;
  }

  /**
   * 將格子索引轉換為座標。
   */
  cellCoordinates(index) {
    this.assertIndex(index, this.cellCount, "cell");

    return {
      x: index % this.width,
      y: Math.floor(index / this.width)
    };
  }

  /**
   * 將頂點索引轉換為座標。
   */
  vertexCoordinates(index) {
    this.assertIndex(index, this.vertexCount, "vertex");

    return {
      x: index % this.vertexWidth,
      y: Math.floor(index / this.vertexWidth)
    };
  }

  /**
   * 取得指定格子的線索。
   * -1 代表沒有線索。
   */
  getClue(x, y) {
    return this.clues[this.cellIndex(x, y)];
  }

  /**
   * 設定指定格子的線索。
   * 數值範圍為 0 至 4，-1 代表移除線索。
   */
  setClue(x, y, value) {
    if (
      !Number.isInteger(value) ||
      value < -1 ||
      value > 4
    ) {
      throw new RangeError("Clue must be between -1 and 4.");
    }

    this.clues[this.cellIndex(x, y)] = value;

    return this;
  }

  /**
   * 取得指定索引的線索。
   */
  getClueByIndex(index) {
    this.assertIndex(index, this.cellCount, "cell");

    return this.clues[index];
  }

  /**
   * 透過索引設定線索。
   */
  setClueByIndex(index, value) {
    this.assertIndex(index, this.cellCount, "cell");

    if (
      !Number.isInteger(value) ||
      value < -1 ||
      value > 4
    ) {
      throw new RangeError("Clue must be between -1 and 4.");
    }

    this.clues[index] = value;

    return this;
  }

  /**
   * 取得指定格子的四個頂點索引。
   *
   * 順序：
   * 0：左上
   * 1：右上
   * 2：右下
   * 3：左下
   */
  getCellVertices(x, y) {
    this.assertCellCoordinates(x, y);

    return [
      this.vertexIndex(x, y),
      this.vertexIndex(x + 1, y),
      this.vertexIndex(x + 1, y + 1),
      this.vertexIndex(x, y + 1)
    ];
  }

  /**
   * 取得指定格子的四個相鄰格子。
   * 不存在的相鄰格子以 -1 表示。
   *
   * 順序：上、右、下、左。
   */
  getCellNeighbors(x, y) {
    this.assertCellCoordinates(x, y);

    return [
      y > 0 ? this.cellIndex(x, y - 1) : -1,
      x < this.width - 1 ? this.cellIndex(x + 1, y) : -1,
      y < this.height - 1 ? this.cellIndex(x, y + 1) : -1,
      x > 0 ? this.cellIndex(x - 1, y) : -1
    ];
  }

  /**
   * 取得指定頂點周圍的格子。
   * 不存在的格子以 -1 表示。
   *
   * 順序：左上、右上、右下、左下。
   */
  getVertexCells(x, y) {
    this.assertVertexCoordinates(x, y);

    return [
      x > 0 && y > 0
        ? this.cellIndex(x - 1, y - 1)
        : -1,

      x < this.width && y > 0
        ? this.cellIndex(x, y - 1)
        : -1,

      x < this.width && y < this.height
        ? this.cellIndex(x, y)
        : -1,

      x > 0 && y < this.height
        ? this.cellIndex(x - 1, y)
        : -1
    ];
  }

  /**
   * 取得指定頂點相鄰的其他頂點。
   * 不存在的頂點以 -1 表示。
   *
   * 順序：上、右、下、左。
   */
  getVertexNeighbors(x, y) {
    this.assertVertexCoordinates(x, y);

    return [
      y > 0
        ? this.vertexIndex(x, y - 1)
        : -1,

      x < this.width
        ? this.vertexIndex(x + 1, y)
        : -1,

      y < this.height
        ? this.vertexIndex(x, y + 1)
        : -1,

      x > 0
        ? this.vertexIndex(x - 1, y)
        : -1
    ];
  }

  /**
   * 取得棋盤基本資訊。
   */
  getDimensions() {
    return {
      width: this.width,
      height: this.height,
      cellCount: this.cellCount,
      vertexWidth: this.vertexWidth,
      vertexHeight: this.vertexHeight,
      vertexCount: this.vertexCount,
      horizontalEdgeCount: this.horizontalEdgeCount,
      verticalEdgeCount: this.verticalEdgeCount,
      edgeCount: this.edgeCount
    };
  }

  /**
   * 取得所有線索的副本。
   */
  getClues() {
    return new Int8Array(this.clues);
  }

  /**
   * 取得棋盤狀態的副本。
   */
  clone() {
    const board = new Board(this.width, this.height);

    board.clues.set(this.clues);
    board.cells.set(this.cells);
    board.vertices.set(this.vertices);
    board.edges.set(this.edges);

    return board;
  }

  /**
   * 將棋盤轉換為可序列化資料。
   */
  toJSON() {
    return {
      width: this.width,
      height: this.height,
      clues: Array.from(this.clues),
      cells: Array.from(this.cells),
      vertices: Array.from(this.vertices),
      edges: Array.from(this.edges)
    };
  }

  /**
   * 從序列化資料建立棋盤。
   */
  static fromJSON(data) {
    if (!data || typeof data !== "object") {
      throw new TypeError("Invalid board data.");
    }

    const board = new Board(data.width, data.height);

    if (
      !Array.isArray(data.clues) ||
      data.clues.length !== board.cellCount
    ) {
      throw new RangeError("Invalid clue data.");
    }

    if (
      !Array.isArray(data.cells) ||
      data.cells.length !== board.cellCount
    ) {
      throw new RangeError("Invalid cell data.");
    }

    if (
      !Array.isArray(data.vertices) ||
      data.vertices.length !== board.vertexCount
    ) {
      throw new RangeError("Invalid vertex data.");
    }

    if (
      !Array.isArray(data.edges) ||
      data.edges.length !== board.edgeCount
    ) {
      throw new RangeError("Invalid edge data.");
    }

    for (const clue of data.clues) {
      if (!Number.isInteger(clue) || clue < -1 || clue > 4) {
        throw new RangeError("Invalid clue value.");
      }
    }

    for (const value of data.edges) {
      if (!Number.isInteger(value) || value < -1 || value > 1) {
        throw new RangeError("Invalid edge state.");
      }
    }

    board.clues.set(data.clues);
    board.cells.set(data.cells);
    board.vertices.set(data.vertices);
    board.edges.set(data.edges);

    return board;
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
   * 驗證一維索引。
   */
  assertIndex(index, length, type) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= length
    ) {
      throw new RangeError(`Invalid ${type} index: ${index}.`);
    }
  }
}

/**
 * 建立數迴棋盤。
 */
export function createBoard(width, height) {
  return new Board(width, height);
}
