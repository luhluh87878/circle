/**
 * Slitherlink Renderer
 *
 * 負責將數迴題目與解答繪製成 SVG。
 *
 * 支援：
 * - 長方形棋盤
 * - 任意棋盤尺寸
 * - 題目線索
 * - 完整解答
 * - 可調整格子、線條與文字樣式
 *
 * 不依賴外部圖片或繪圖套件。
 */

import {
  EDGE_CONFIG
} from "../config.js";

const DEFAULT_STYLE = Object.freeze({
  cellSize: 28,

  padding: 12,

  background: "#FFFFFF",

  gridColor: "#A8A8A8",

  gridWidth: 0.8,

  solutionColor: "#111111",

  solutionWidth: 3,

  clueColor: "#111111",

  clueFontSize: 13,

  clueFontFamily:
    "Arial, 'Noto Sans TC', sans-serif",

  showOuterBorder: true,

  outerBorderColor: "#111111",

  outerBorderWidth: 1.4,

  showEmptyClues: false,

  emptyClueColor: "#CCCCCC"
});

export class SlitherlinkRenderer {
  constructor(options = {}) {
    this.style = {
      ...DEFAULT_STYLE,
      ...options
    };

    this.validateStyle();
  }

  /**
   * 驗證繪圖設定。
   */
  validateStyle() {
    const numericProperties = [
      "cellSize",
      "padding",
      "gridWidth",
      "solutionWidth",
      "clueFontSize",
      "outerBorderWidth"
    ];

    for (const property of numericProperties) {
      const value = this.style[property];

      if (
        !Number.isFinite(value) ||
        value < 0
      ) {
        throw new RangeError(
          `Invalid renderer setting: ${property}`
        );
      }
    }

    if (this.style.cellSize <= 0) {
      throw new RangeError(
        "cellSize must be greater than zero."
      );
    }
  }

  /**
   * 建立 SVG namespace 元素。
   */
  createElement(name, attributes = {}) {
    const element = document.createElementNS(
      "http://www.w3.org/2000/svg",
      name
    );

    for (const [key, value] of Object.entries(attributes)) {
      if (value === undefined || value === null) {
        continue;
      }

      element.setAttribute(key, String(value));
    }

    return element;
  }

  /**
   * 建立棋盤 SVG 外框。
   */
  createSVG(width, height) {
    const {
      cellSize,
      padding,
      background
    } = this.style;

    const boardWidth = width * cellSize;
    const boardHeight = height * cellSize;

    const svg = this.createElement("svg", {
      xmlns: "http://www.w3.org/2000/svg",

      viewBox: [
        0,
        0,
        boardWidth + padding * 2,
        boardHeight + padding * 2
      ].join(" "),

      width: boardWidth + padding * 2,

      height: boardHeight + padding * 2,

      role: "img",

      "aria-label": `Slitherlink ${width} by ${height}`
    });

    svg.style.display = "block";
    svg.style.background = background;
    svg.style.maxWidth = "100%";
    svg.style.height = "auto";

    return svg;
  }

  /**
   * 建立棋盤背景。
   */
  drawBackground(svg, width, height) {
    const {
      cellSize,
      padding,
      background
    } = this.style;

    const rect = this.createElement("rect", {
      x: padding,
      y: padding,

      width: width * cellSize,
      height: height * cellSize,

      fill: background
    });

    svg.appendChild(rect);
  }

  /**
   * 繪製格線。
   */
  drawGrid(svg, width, height) {
    const {
      cellSize,
      padding,
      gridColor,
      gridWidth
    } = this.style;

    const group = this.createElement("g", {
      fill: "none",

      stroke: gridColor,

      "stroke-width": gridWidth,

      "shape-rendering": "geometricPrecision"
    });

    const boardWidth = width * cellSize;
    const boardHeight = height * cellSize;

    for (let x = 0; x <= width; x++) {
      const position = padding + x * cellSize;

      group.appendChild(
        this.createElement("line", {
          x1: position,
          y1: padding,

          x2: position,
          y2: padding + boardHeight
        })
      );
    }

    for (let y = 0; y <= height; y++) {
      const position = padding + y * cellSize;

      group.appendChild(
        this.createElement("line", {
          x1: padding,
          y1: position,

          x2: padding + boardWidth,
          y2: position
        })
      );
    }

    svg.appendChild(group);
  }

  /**
   * 繪製外框。
   */
  drawOuterBorder(svg, width, height) {
    if (!this.style.showOuterBorder) {
      return;
    }

    const {
      cellSize,
      padding,
      outerBorderColor,
      outerBorderWidth
    } = this.style;

    const rect = this.createElement("rect", {
      x: padding,
      y: padding,

      width: width * cellSize,
      height: height * cellSize,

      fill: "none",

      stroke: outerBorderColor,

      "stroke-width": outerBorderWidth
    });

    svg.appendChild(rect);
  }

  /**
   * 繪製題目數字。
   *
   * clues 格式：
   * [
   *   [1, -1, 2],
   *   [0,  3, 1]
   * ]
   *
   * -1 代表空白。
   */
  drawClues(svg, clues, width, height) {
    const {
      cellSize,
      padding,
      clueColor,
      clueFontSize,
      clueFontFamily,
      showEmptyClues,
      emptyClueColor
    } = this.style;

    const group = this.createElement("g", {
      "text-anchor": "middle",

      "dominant-baseline": "central",

      "font-family": clueFontFamily,

      "font-size": clueFontSize,

      "font-weight": "500"
    });

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const clue = clues[y][x];

        if (
          clue === -1 &&
          !showEmptyClues
        ) {
          continue;
        }

        if (
          clue !== -1 &&
          (
            !Number.isInteger(clue) ||
            clue < 0 ||
            clue > 4
          )
        ) {
          throw new RangeError(
            `Invalid clue at (${x}, ${y}).`
          );
        }

        const text = this.createElement("text", {
          x: padding + (x + 0.5) * cellSize,

          y: padding + (y + 0.5) * cellSize,

          fill:
            clue === -1
              ? emptyClueColor
              : clueColor
        });

        text.textContent =
          clue === -1 ? "" : String(clue);

        group.appendChild(text);
      }
    }

    svg.appendChild(group);
  }

  /**
   * 從完整解答中繪製封閉迴路。
   *
   * solution 可以是：
   * - Int8Array
   * - Array
   *
   * 每條邊的狀態：
   * EDGE_CONFIG.STATES.ON
   * EDGE_CONFIG.STATES.OFF
   */
  drawSolution(
    svg,
    edgeManager,
    solution,
    width,
    height
  ) {
    const {
      cellSize,
      padding,
      solutionColor,
      solutionWidth
    } = this.style;

    const expectedEdgeCount =
      height * (width + 1) +
      width * (height + 1);

    if (
      !solution ||
      solution.length !== expectedEdgeCount
    ) {
      throw new RangeError(
        "Solution edge count does not match board dimensions."
      );
    }

    const group = this.createElement("g", {
      fill: "none",

      stroke: solutionColor,

      "stroke-width": solutionWidth,

      "stroke-linecap": "round",

      "stroke-linejoin": "round"
    });

    for (
      let edgeIndex = 0;
      edgeIndex < solution.length;
      edgeIndex++
    ) {
      const state = solution[edgeIndex];

      if (
        state !== EDGE_CONFIG.STATES.ON &&
        state !== EDGE_CONFIG.STATES.OFF
      ) {
        throw new Error(
          `Incomplete solution at edge ${edgeIndex}.`
        );
      }

      if (state !== EDGE_CONFIG.STATES.ON) {
        continue;
      }

      const coordinates =
        edgeManager.getEdgeCoordinates(edgeIndex);

      const { x, y, orientation } = coordinates;

      let x1;
      let y1;
      let x2;
      let y2;

      if (orientation === "horizontal") {
        x1 = padding + x * cellSize;
        y1 = padding + y * cellSize;

        x2 = padding + (x + 1) * cellSize;
        y2 = y1;
      } else if (orientation === "vertical") {
        x1 = padding + x * cellSize;
        y1 = padding + y * cellSize;

        x2 = x1;
        y2 = padding + (y + 1) * cellSize;
      } else {
        throw new Error(
          `Unknown edge orientation: ${orientation}`
        );
      }

      group.appendChild(
        this.createElement("line", {
          x1,
          y1,
          x2,
          y2
        })
      );
    }

    svg.appendChild(group);
  }

  /**
   * 繪製題目。
   */
  renderPuzzle(puzzle, options = {}) {
    this.validatePuzzle(puzzle);

    const width = puzzle.width;
    const height = puzzle.height;

    const svg = this.createSVG(
      width,
      height
    );

    this.drawBackground(svg, width, height);

    this.drawGrid(svg, width, height);

    this.drawClues(
      svg,
      puzzle.clues,
      width,
      height
    );

    this.drawOuterBorder(
      svg,
      width,
      height
    );

    if (options.title) {
      svg.setAttribute(
        "aria-label",
        options.title
      );
    }

    return svg;
  }

  /**
   * 繪製解答。
   */
  renderSolution(
    puzzle,
    edgeManager,
    solution = puzzle.solution
  ) {
    this.validatePuzzle(puzzle);

    const width = puzzle.width;
    const height = puzzle.height;

    const svg = this.createSVG(
      width,
      height
    );

    this.drawBackground(svg, width, height);

    this.drawGrid(svg, width, height);

    this.drawClues(
      svg,
      puzzle.clues,
      width,
      height
    );

    this.drawSolution(
      svg,
      edgeManager,
      solution,
      width,
      height
    );

    this.drawOuterBorder(
      svg,
      width,
      height
    );

    return svg;
  }

  /**
   * 驗證題目資料。
   */
  validatePuzzle(puzzle) {
    if (!puzzle || typeof puzzle !== "object") {
      throw new TypeError(
        "Invalid puzzle object."
      );
    }

    const { width, height, clues } = puzzle;

    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width <= 0 ||
      height <= 0
    ) {
      throw new RangeError(
        "Invalid puzzle dimensions."
      );
    }

    if (
      !Array.isArray(clues) ||
      clues.length !== height
    ) {
      throw new TypeError(
        "Invalid clue matrix height."
      );
    }

    for (let y = 0; y < height; y++) {
      if (
        !Array.isArray(clues[y]) ||
        clues[y].length !== width
      ) {
        throw new TypeError(
          `Invalid clue matrix width at row ${y}.`
        );
      }

      for (let x = 0; x < width; x++) {
        const clue = clues[y][x];

        if (
          !Number.isInteger(clue) ||
          clue < -1 ||
          clue > 4
        ) {
          throw new RangeError(
            `Invalid clue value at (${x}, ${y}).`
          );
        }
      }
    }
  }

  /**
   * 將 SVG 轉為字串。
   */
  toString(svg) {
    if (
      !svg ||
      svg.namespaceURI !==
        "http://www.w3.org/2000/svg"
    ) {
      throw new TypeError(
        "Expected an SVG element."
      );
    }

    return new XMLSerializer().serializeToString(
      svg
    );
  }

  /**
   * 將 SVG 插入指定容器。
   */
  mount(svg, container) {
    if (!(container instanceof Element)) {
      throw new TypeError(
        "Invalid render container."
      );
    }

    if (
      !svg ||
      svg.namespaceURI !==
        "http://www.w3.org/2000/svg"
    ) {
      throw new TypeError(
        "Expected an SVG element."
      );
    }

    container.replaceChildren(svg);

    return svg;
  }

  /**
   * 建立 Blob，供下載或 PDF 輸出使用。
   */
  toBlob(svg) {
    const source = this.toString(svg);

    return new Blob(
      [source],
      {
        type: "image/svg+xml;charset=utf-8"
      }
    );
  }
}

/**
 * 快速建立 Renderer。
 */
export function createRenderer(options = {}) {
  return new SlitherlinkRenderer(options);
}

/**
 * 快速繪製題目。
 */
export function renderPuzzle(
  puzzle,
  options = {}
) {
  const renderer = createRenderer(options);

  return renderer.renderPuzzle(puzzle);
}
