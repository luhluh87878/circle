/**
 * Slitherlink PDF Exporter
 *
 * 使用 jsPDF 輸出向量 PDF。
 *
 * 功能：
 * - 題目與解答交錯排列
 * - 題目與解答使用完全相同的棋盤位置
 * - 正方形格子，不拉伸棋盤
 * - 向量格線、數字與解答線
 * - 支援 A4、A3 與直向、橫向
 * - 支援姓名、日期、題號與 Seed 欄位
 *
 * jsPDF 必須由外部載入固定版本，
 * 不在此模組內自行下載或引入網路資源。
 */

import {
  PDF_CONFIG,
  EDGE_CONFIG,
  ERROR_CODE
} from "../config.js";

import { Board } from "../core/board.js";
import { EdgeManager } from "../core/edge-manager.js";

import {
  PDFLayout
} from "./pdf-layout.js";

const DEFAULT_EXPORT_OPTIONS = Object.freeze({
  paper: PDF_CONFIG.DEFAULT_PAPER,

  orientation:
    PDF_CONFIG.DEFAULT_ORIENTATION,

  margin: PDF_CONFIG.MARGIN_MM,

  interleavePages:
    PDF_CONFIG.INTERLEAVE_PAGES,

  alignPuzzleAndSolution:
    PDF_CONFIG.ALIGN_PUZZLE_AND_SOLUTION,

  showPuzzleNumber:
    PDF_CONFIG.SHOW_PUZZLE_NUMBER,

  showNameField:
    PDF_CONFIG.SHOW_NAME_FIELD,

  showDateField:
    PDF_CONFIG.SHOW_DATE_FIELD,

  showSeed:
    PDF_CONFIG.SHOW_SEED,

  gridLineWidth:
    PDF_CONFIG.GRID_LINE_WIDTH_MM,

  solutionLineWidth:
    PDF_CONFIG.SOLUTION_LINE_WIDTH_MM,

  clueFontSize:
    PDF_CONFIG.CLUE_FONT_SIZE_PT,

  filename: "slitherlink-puzzles.pdf",

  title: "Slitherlink Puzzles",

  author: "Slitherlink Generator",

  subject: "Slitherlink Puzzle Collection",

  language: "zh-TW",

  includeMetadata: true
});

export class PDFExporter {
  constructor(options = {}) {
    this.options = {
      ...DEFAULT_EXPORT_OPTIONS,
      ...options
    };

    this.validateOptions();

    this.layout = new PDFLayout(
      this.options
    );

    this.cancelled = false;

    this.exporting = false;
  }

  /**
   * 驗證輸出設定。
   */
  validateOptions() {
    if (
      typeof this.options.filename !== "string" ||
      !this.options.filename.trim()
    ) {
      throw new TypeError(
        "A valid PDF filename is required."
      );
    }

    if (
      !Number.isFinite(this.options.gridLineWidth) ||
      this.options.gridLineWidth <= 0
    ) {
      throw new RangeError(
        "Invalid grid line width."
      );
    }

    if (
      !Number.isFinite(this.options.solutionLineWidth) ||
      this.options.solutionLineWidth <= 0
    ) {
      throw new RangeError(
        "Invalid solution line width."
      );
    }
  }

  /**
   * 取得 jsPDF 建構子。
   *
   * 可由 options.jsPDF 傳入，
   * 或使用固定版本 CDN 載入後的全域建構子。
   */
  getJsPDFConstructor() {
    if (
      typeof this.options.jsPDF === "function"
    ) {
      return this.options.jsPDF;
    }

    const constructor =
      globalThis.jspdf?.jsPDF ??
      globalThis.jsPDF;

    if (typeof constructor !== "function") {
      throw new Error(
        "jsPDF is not available. Load the fixed jsPDF version before exporting."
      );
    }

    return constructor;
  }

  /**
   * 驗證題目集合。
   */
  validatePuzzles(puzzles) {
    if (
      !Array.isArray(puzzles) ||
      puzzles.length === 0
    ) {
      throw new TypeError(
        "At least one puzzle is required."
      );
    }

    for (let index = 0; index < puzzles.length; index++) {
      const puzzle = puzzles[index];

      if (!puzzle || typeof puzzle !== "object") {
        throw new TypeError(
          `Invalid puzzle at index ${index}.`
        );
      }

      if (
        !Number.isInteger(puzzle.width) ||
        !Number.isInteger(puzzle.height) ||
        puzzle.width <= 0 ||
        puzzle.height <= 0
      ) {
        throw new RangeError(
          `Invalid dimensions at puzzle ${index + 1}.`
        );
      }

      if (
        !Array.isArray(puzzle.clues) ||
        puzzle.clues.length !== puzzle.height
      ) {
        throw new TypeError(
          `Invalid clue matrix at puzzle ${index + 1}.`
        );
      }

      for (let y = 0; y < puzzle.height; y++) {
        if (
          !Array.isArray(puzzle.clues[y]) ||
          puzzle.clues[y].length !== puzzle.width
        ) {
          throw new TypeError(
            `Invalid clue row ${y} at puzzle ${index + 1}.`
          );
        }

        for (let x = 0; x < puzzle.width; x++) {
          const clue = puzzle.clues[y][x];

          if (
            !Number.isInteger(clue) ||
            clue < -1 ||
            clue > 4
          ) {
            throw new RangeError(
              `Invalid clue at puzzle ${index + 1}, (${x}, ${y}).`
            );
          }
        }
      }

      const expectedEdges =
        puzzle.height * (puzzle.width + 1) +
        puzzle.width * (puzzle.height + 1);

      if (
        !puzzle.solution ||
        puzzle.solution.length !== expectedEdges
      ) {
        throw new RangeError(
          `Invalid solution edge count at puzzle ${index + 1}.`
        );
      }

      for (
        let edgeIndex = 0;
        edgeIndex < expectedEdges;
        edgeIndex++
      ) {
        const state = puzzle.solution[edgeIndex];

        if (
          state !== EDGE_CONFIG.STATES.ON &&
          state !== EDGE_CONFIG.STATES.OFF
        ) {
          throw new Error(
            `Incomplete solution at puzzle ${index + 1}, edge ${edgeIndex}.`
          );
        }
      }

      if (
        puzzle.validation &&
        puzzle.validation.valid !== true
      ) {
        throw new Error(
          `Puzzle ${index + 1} has not passed validation.`
        );
      }
    }
  }

  /**
   * 建立 jsPDF 文件。
   */
  createDocument() {
    const jsPDF = this.getJsPDFConstructor();

    return new jsPDF({
      orientation: this.options.orientation,

      unit: "mm",

      format: this.options.paper,

      compress: true,

      putOnlyUsedFonts: true
    });
  }

  /**
   * 設定 PDF 文件資訊。
   */
  setDocumentMetadata(doc) {
    if (!this.options.includeMetadata) {
      return;
    }

    if (typeof doc.setProperties === "function") {
      doc.setProperties({
        title: this.options.title,

        author: this.options.author,

        subject: this.options.subject,

        creator: "Slitherlink Generator",

        keywords:
          "Slitherlink, Puzzle, Logic, Generator"
      });
    }
  }

  /**
   * 設定繪圖顏色。
   */
  setDrawColor(doc, color) {
    doc.setDrawColor(
      color[0],
      color[1],
      color[2]
    );
  }

  /**
   * 繪製頁面標題。
   */
  drawHeader(doc, page) {
    const header = page.header;

    if (!header.title) {
      return;
    }

    doc.setTextColor(20, 20, 20);

    doc.setFont("helvetica", "bold");

    doc.setFontSize(13);

    doc.text(
      header.title,
      header.x,
      header.y + 8
    );

    doc.setFont("helvetica", "normal");
  }

  /**
   * 繪製資料欄位。
   */
  drawMetadata(doc, page, puzzle) {
    const metadata = page.metadata;

    if (!metadata.fields.length) {
      return;
    }

    const y =
      metadata.y + metadata.height - 2;

    doc.setFont("helvetica", "normal");

    doc.setFontSize(8);

    doc.setTextColor(80, 80, 80);

    for (const field of metadata.fields) {
      const label = field.label;

      let value = "";

      if (
        field.type === "date"
      ) {
        value = "";
      } else if (
        field.type === "seed" &&
        puzzle.seed !== null &&
        puzzle.seed !== undefined
      ) {
        value = String(puzzle.seed);
      }

      const labelWidth =
        doc.getTextWidth(`${label}：`);

      doc.text(
        `${label}：`,
        field.x,
        y
      );

      const lineStart =
        field.x + labelWidth + 1;

      const lineEnd =
        field.x + field.width - 2;

      doc.setDrawColor(150, 150, 150);

      doc.setLineWidth(0.15);

      doc.line(
        lineStart,
        y + 0.5,
        lineEnd,
        y + 0.5
      );

      if (value) {
        doc.text(
          value,
          lineStart + 1,
          y - 1
        );
      }
    }
  }

  /**
   * 繪製棋盤背景。
   */
  drawBoardBackground(doc, geometry) {
    doc.setFillColor(255, 255, 255);

    doc.rect(
      geometry.x,
      geometry.y,
      geometry.width,
      geometry.height,
      "F"
    );
  }

  /**
   * 繪製格線。
   */
  drawGrid(doc, geometry) {
    const {
      x,
      y,
      cellSize,
      columns,
      rows
    } = geometry;

    doc.setDrawColor(165, 165, 165);

    doc.setLineWidth(
      this.options.gridLineWidth
    );

    for (let column = 0; column <= columns; column++) {
      const px = x + column * cellSize;

      doc.line(
        px,
        y,
        px,
        y + rows * cellSize
      );
    }

    for (let row = 0; row <= rows; row++) {
      const py = y + row * cellSize;

      doc.line(
        x,
        py,
        x + columns * cellSize,
        py
      );
    }

    /**
     * 外框使用較深線條。
     */
    doc.setDrawColor(30, 30, 30);

    doc.setLineWidth(0.3);

    doc.rect(
      x,
      y,
      geometry.width,
      geometry.height
    );
  }

  /**
   * 繪製線索數字。
   */
  drawClues(doc, puzzle, geometry) {
    const {
      x,
      y,
      cellSize
    } = geometry;

    doc.setFont("helvetica", "normal");

    doc.setFontSize(
      this.options.clueFontSize
    );

    doc.setTextColor(20, 20, 20);

    for (let row = 0; row < puzzle.height; row++) {
      for (let column = 0; column < puzzle.width; column++) {
        const clue = puzzle.clues[row][column];

        if (clue === -1) {
          continue;
        }

        const centerX =
          x + (column + 0.5) * cellSize;

        const centerY =
          y + (row + 0.5) * cellSize;

        doc.text(
          String(clue),
          centerX,
          centerY,
          {
            align: "center",
            baseline: "middle"
          }
        );
      }
    }
  }

  /**
   * 建立棋盤與邊管理器。
   *
   * 使用 EdgeManager 的邊座標定義，
   * 確保 PDF 與核心資料結構一致。
   */
  createEdgeContext(puzzle) {
    const board = new Board(
      puzzle.width,
      puzzle.height
    );

    const edgeManager = new EdgeManager(
      board
    );

    return {
      board,
      edgeManager
    };
  }

  /**
   * 繪製解答線。
   */
  drawSolution(doc, puzzle, geometry, edgeManager) {
    const {
      x,
      y,
      cellSize
    } = geometry;

    const solution = puzzle.solution;

    doc.setDrawColor(20, 20, 20);

    doc.setLineWidth(
      this.options.solutionLineWidth
    );

    doc.setLineCap("round");

    doc.setLineJoin("round");

    for (
      let edgeIndex = 0;
      edgeIndex < solution.length;
      edgeIndex++
    ) {
      if (
        solution[edgeIndex] !==
        EDGE_CONFIG.STATES.ON
      ) {
        continue;
      }

      const coordinates =
        edgeManager.getEdgeCoordinates(edgeIndex);

      const {
        x: edgeX,
        y: edgeY,
        orientation
      } = coordinates;

      let x1;
      let y1;
      let x2;
      let y2;

      if (orientation === "horizontal") {
        x1 = x + edgeX * cellSize;
        y1 = y + edgeY * cellSize;

        x2 = x + (edgeX + 1) * cellSize;
        y2 = y1;
      } else if (orientation === "vertical") {
        x1 = x + edgeX * cellSize;
        y1 = y + edgeY * cellSize;

        x2 = x1;
        y2 = y + (edgeY + 1) * cellSize;
      } else {
        throw new Error(
          `Unknown edge orientation: ${orientation}`
        );
      }

      doc.line(
        x1,
        y1,
        x2,
        y2
      );
    }

    /**
     * 還原線帽設定，避免影響其他繪圖。
     */
    doc.setLineCap("butt");

    doc.setLineJoin("miter");
  }

  /**
   * 繪製頁尾。
   */
  drawFooter(doc, page) {
    const footer = page.footer;

    doc.setFont("helvetica", "normal");

    doc.setFontSize(8);

    doc.setTextColor(130, 130, 130);

    doc.text(
      `${footer.pageNumber} / ${footer.totalPages}`,
      footer.x + footer.width,
      footer.y + 5,
      {
        align: "right"
      }
    );
  }

  /**
   * 繪製單頁。
   */
  drawPage(doc, page, puzzle, edgeContext) {
    this.drawHeader(doc, page);

    this.drawMetadata(
      doc,
      page,
      puzzle
    );

    this.drawBoardBackground(
      doc,
      page.board
    );

    this.drawGrid(
      doc,
      page.board
    );

    this.drawClues(
      doc,
      puzzle,
      page.board
    );

    if (page.type === "solution") {
      this.drawSolution(
        doc,
        puzzle,
        page.board,
        edgeContext.edgeManager
      );
    }

    this.drawFooter(
      doc,
      page
    );
  }

  /**
   * 建立 PDF 文件。
   */
  createPDF(puzzles, onProgress = null) {
    this.validatePuzzles(puzzles);

    const doc = this.createDocument();

    this.setDocumentMetadata(doc);

    const documentLayout =
      this.layout.createDocumentLayout(puzzles);

    const edgeContexts = new Map();

    for (const puzzle of puzzles) {
      edgeContexts.set(
        puzzle.id,
        this.createEdgeContext(puzzle)
      );
    }

    for (
      let pageIndex = 0;
      pageIndex < documentLayout.pages.length;
      pageIndex++
    ) {
      if (this.cancelled) {
        throw new Error(
          "PDF export cancelled."
        );
      }

      const page = documentLayout.pages[pageIndex];

      const puzzle = puzzles.find(
        item => item.id === page.puzzleId
      );

      if (!puzzle) {
        throw new Error(
          `Puzzle ${page.puzzleId} not found.`
        );
      }

      if (pageIndex > 0) {
        doc.addPage(
          this.options.paper,
          this.options.orientation
        );
      }

      const edgeContext =
        edgeContexts.get(puzzle.id);

      this.drawPage(
        doc,
        page,
        puzzle,
        edgeContext
      );

      if (typeof onProgress === "function") {
        onProgress({
          completed: pageIndex + 1,

          total: documentLayout.pageCount,

          percentage:
            Math.round(
              ((pageIndex + 1) /
                documentLayout.pageCount) *
                100
            ),

          pageType: page.type,

          puzzleId: puzzle.id
        });
      }
    }

    return {
      doc,
      layout: documentLayout
    };
  }

  /**
   * 匯出 PDF 並觸發下載。
   */
  async export(puzzles, options = {}) {
    if (this.exporting) {
      throw new Error(
        "PDF export is already running."
      );
    }

    this.exporting = true;
    this.cancelled = false;

    try {
      const { doc, layout } = this.createPDF(
        puzzles,
        options.onProgress
      );

      if (this.cancelled) {
        throw new Error(
          "PDF export cancelled."
        );
      }

      const filename =
        options.filename ??
        this.options.filename;

      doc.save(filename);

      return {
        success: true,

        filename,

        pageCount: layout.pageCount,

        puzzleCount: layout.puzzleCount
      };
    } catch (error) {
      if (this.cancelled) {
        return {
          success: false,
          cancelled: true,
          error: error.message
        };
      }

      throw new Error(
        `${ERROR_CODE.EXPORT_FAILED}: ${error.message}`
      );
    } finally {
      this.exporting = false;
    }
  }

  /**
   * 取得 PDF Blob。
   *
   * 不會自動下載。
   */
  async toBlob(puzzles, options = {}) {
    if (this.exporting) {
      throw new Error(
        "PDF export is already running."
      );
    }

    this.exporting = true;
    this.cancelled = false;

    try {
      const { doc, layout } = this.createPDF(
        puzzles,
        options.onProgress
      );

      if (this.cancelled) {
        throw new Error(
          "PDF export cancelled."
        );
      }

      const blob = doc.output("blob");

      return {
        success: true,

        blob,

        filename:
          options.filename ??
          this.options.filename,

        pageCount: layout.pageCount,

        puzzleCount: layout.puzzleCount
      };
    } finally {
      this.exporting = false;
    }
  }

  /**
   * 取消輸出。
   *
   * jsPDF 的同步繪製無法在執行中途被打斷，
   * 此旗標會在下一個頁面繪製前生效。
   */
  cancel() {
    if (!this.exporting) {
      return false;
    }

    this.cancelled = true;

    return true;
  }

  /**
   * 重設狀態。
   */
  reset() {
    if (this.exporting) {
      return false;
    }

    this.cancelled = false;

    return true;
  }
}

/**
 * 建立 PDF 輸出器。
 */
export function createPDFExporter(options = {}) {
  return new PDFExporter(options);
}

/**
 * 快速匯出 PDF。
 */
export async function exportPDF(
  puzzles,
  options = {}
) {
  const exporter = createPDFExporter(options);

  return exporter.export(
    puzzles,
    options
  );
}
