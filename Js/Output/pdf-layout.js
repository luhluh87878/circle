/**
 * Slitherlink PDF Layout
 *
 * 負責計算 PDF 頁面配置。
 *
 * 不直接操作 jsPDF，僅產生可供 pdf-export.js
 * 使用的頁面與棋盤幾何配置。
 *
 * 頁面順序：
 * 題目 1 → 解答 1 → 題目 2 → 解答 2 → ...
 */

import {
  PDF_CONFIG
} from "../config.js";

const MM_PER_PT = 25.4 / 72;

const PAPER_DIMENSIONS = {
  A4: {
    width: 210,
    height: 297
  },

  A3: {
    width: 297,
    height: 420
  }
};

const DEFAULT_LAYOUT_OPTIONS = Object.freeze({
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

  minimumCellSize: 2.2,

  maximumCellSize: 12,

  headerHeight: 15,

  footerHeight: 8,

  metadataHeight: 12,

  sectionGap: 4
});

export class PDFLayout {
  constructor(options = {}) {
    this.options = {
      ...DEFAULT_LAYOUT_OPTIONS,
      ...options
    };

    this.validateOptions();

    this.paper = this.getPaperDimensions();

    this.pageWidth = this.paper.width;
    this.pageHeight = this.paper.height;

    this.content = this.calculateContentArea();
  }

  /**
   * 驗證配置。
   */
  validateOptions() {
    if (
      !Object.hasOwn(
        PAPER_DIMENSIONS,
        this.options.paper
      )
    ) {
      throw new RangeError(
        `Unsupported paper size: ${this.options.paper}`
      );
    }

    if (
      !["portrait", "landscape"].includes(
        this.options.orientation
      )
    ) {
      throw new RangeError(
        "Orientation must be portrait or landscape."
      );
    }

    const positiveValues = [
      "margin",
      "minimumCellSize",
      "maximumCellSize",
      "headerHeight",
      "footerHeight",
      "clueFontSize"
    ];

    for (const key of positiveValues) {
      const value = this.options[key];

      if (
        !Number.isFinite(value) ||
        value <= 0
      ) {
        throw new RangeError(
          `Invalid PDF layout option: ${key}`
        );
      }
    }

    if (
      this.options.minimumCellSize >
      this.options.maximumCellSize
    ) {
      throw new RangeError(
        "minimumCellSize cannot exceed maximumCellSize."
      );
    }

    if (
      this.options.margin * 2 >=
      Math.min(
        PAPER_DIMENSIONS[this.options.paper].width,
        PAPER_DIMENSIONS[this.options.paper].height
      )
    ) {
      throw new RangeError(
        "PDF margins leave no usable page area."
      );
    }
  }

  /**
   * 取得紙張尺寸。
   */
  getPaperDimensions() {
    const dimensions = {
      ...PAPER_DIMENSIONS[this.options.paper]
    };

    if (
      this.options.orientation === "landscape"
    ) {
      return {
        width: dimensions.height,
        height: dimensions.width
      };
    }

    return dimensions;
  }

  /**
   * 計算可用內容區域。
   */
  calculateContentArea() {
    const margin = this.options.margin;

    return {
      x: margin,
      y: margin,

      width:
        this.pageWidth - margin * 2,

      height:
        this.pageHeight - margin * 2
    };
  }

  /**
   * 計算棋盤在頁面中的可用區域。
   */
  calculateBoardArea() {
    const {
      headerHeight,
      footerHeight,
      metadataHeight,
      sectionGap
    } = this.options;

    const topReserved =
      headerHeight +
      metadataHeight +
      sectionGap;

    const bottomReserved =
      footerHeight +
      sectionGap;

    return {
      x: this.content.x,

      y: this.content.y + topReserved,

      width: this.content.width,

      height:
        this.content.height -
        topReserved -
        bottomReserved
    };
  }

  /**
   * 計算棋盤尺寸。
   *
   * 棋盤維持正方形格子，不會因為頁面比例
   * 而拉伸成不規則格子。
   */
  calculateBoardGeometry(
    boardWidth,
    boardHeight
  ) {
    this.validateBoardDimensions(
      boardWidth,
      boardHeight
    );

    const area = this.calculateBoardArea();

    const cellSize = Math.min(
      area.width / boardWidth,
      area.height / boardHeight,
      this.options.maximumCellSize
    );

    if (
      cellSize < this.options.minimumCellSize
    ) {
      throw new RangeError(
        `Board is too large for this PDF page. ` +
        `Calculated cell size: ${cellSize.toFixed(2)} mm.`
      );
    }

    const actualWidth =
      boardWidth * cellSize;

    const actualHeight =
      boardHeight * cellSize;

    const x =
      area.x + (area.width - actualWidth) / 2;

    const y =
      area.y + (area.height - actualHeight) / 2;

    return {
      x,
      y,

      width: actualWidth,
      height: actualHeight,

      cellSize,

      columns: boardWidth,
      rows: boardHeight,

      right: x + actualWidth,
      bottom: y + actualHeight
    };
  }

  /**
   * 驗證棋盤尺寸。
   */
  validateBoardDimensions(width, height) {
    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width <= 0 ||
      height <= 0
    ) {
      throw new RangeError(
        "Invalid board dimensions."
      );
    }
  }

  /**
   * 計算標題區域。
   */
  calculateHeader(puzzleNumber) {
    const {
      headerHeight,
      showPuzzleNumber
    } = this.options;

    return {
      x: this.content.x,

      y: this.content.y,

      width: this.content.width,

      height: headerHeight,

      title:
        showPuzzleNumber
          ? `Puzzle ${puzzleNumber}`
          : null
    };
  }

  /**
   * 計算資料欄位區域。
   */
  calculateMetadata() {
    const {
      showNameField,
      showDateField,
      showSeed,
      metadataHeight
    } = this.options;

    const fields = [];

    if (showNameField) {
      fields.push({
        type: "name",
        label: "姓名",
        widthRatio: 0.5
      });
    }

    if (showDateField) {
      fields.push({
        type: "date",
        label: "日期",
        widthRatio: 0.3
      });
    }

    if (showSeed) {
      fields.push({
        type: "seed",
        label: "Seed",
        widthRatio: 0.2
      });
    }

    const totalRatio = fields.reduce(
      (sum, field) => sum + field.widthRatio,
      0
    );

    let currentX = this.content.x;

    for (const field of fields) {
      field.x = currentX;

      field.width =
        this.content.width *
        field.widthRatio /
        totalRatio;

      currentX += field.width;
    }

    return {
      x: this.content.x,

      y:
        this.content.y +
        this.options.headerHeight,

      width: this.content.width,

      height: metadataHeight,

      fields
    };
  }

  /**
   * 計算頁尾區域。
   */
  calculateFooter(pageNumber, totalPages) {
    return {
      x: this.content.x,

      y:
        this.pageHeight -
        this.options.margin -
        this.options.footerHeight,

      width: this.content.width,

      height: this.options.footerHeight,

      pageNumber,

      totalPages
    };
  }

  /**
   * 建立單頁配置。
   */
  createPageLayout(
    puzzle,
    type,
    pageNumber,
    totalPages
  ) {
    if (
      !puzzle ||
      !Number.isInteger(puzzle.width) ||
      !Number.isInteger(puzzle.height)
    ) {
      throw new TypeError(
        "Invalid puzzle data."
      );
    }

    if (
      type !== "puzzle" &&
      type !== "solution"
    ) {
      throw new RangeError(
        "Page type must be puzzle or solution."
      );
    }

    const board = this.calculateBoardGeometry(
      puzzle.width,
      puzzle.height
    );

    return {
      pageNumber,

      totalPages,

      type,

      puzzleId: puzzle.id,

      width: this.pageWidth,

      height: this.pageHeight,

      paper: this.options.paper,

      orientation: this.options.orientation,

      header: this.calculateHeader(
        puzzle.id
      ),

      metadata: this.calculateMetadata(),

      board,

      footer: this.calculateFooter(
        pageNumber,
        totalPages
      ),

      style: {
        gridLineWidth:
          this.options.gridLineWidth,

        solutionLineWidth:
          this.options.solutionLineWidth,

        clueFontSize:
          this.options.clueFontSize
      }
    };
  }

  /**
   * 建立所有頁面的配置。
   *
   * 預設順序：
   * 題1、解1、題2、解2……
   *
   * 如果關閉交錯排列：
   * 題1、題2、解1、解2……
   */
  createDocumentLayout(puzzles) {
    if (
      !Array.isArray(puzzles) ||
      puzzles.length === 0
    ) {
      throw new TypeError(
        "At least one puzzle is required."
      );
    }

    for (const puzzle of puzzles) {
      this.validateBoardDimensions(
        puzzle.width,
        puzzle.height
      );
    }

    const pageCount = puzzles.length * 2;

    const pageDefinitions = [];

    if (this.options.interleavePages) {
      for (const puzzle of puzzles) {
        pageDefinitions.push({
          puzzle,
          type: "puzzle"
        });

        pageDefinitions.push({
          puzzle,
          type: "solution"
        });
      }
    } else {
      for (const puzzle of puzzles) {
        pageDefinitions.push({
          puzzle,
          type: "puzzle"
        });
      }

      for (const puzzle of puzzles) {
        pageDefinitions.push({
          puzzle,
          type: "solution"
        });
      }
    }

    const pages = pageDefinitions.map(
      (definition, index) =>
        this.createPageLayout(
          definition.puzzle,
          definition.type,
          index + 1,
          pageCount
        )
    );

    return {
      paper: this.options.paper,

      orientation: this.options.orientation,

      pageWidth: this.pageWidth,

      pageHeight: this.pageHeight,

      pageCount,

      puzzleCount: puzzles.length,

      interleavePages:
        this.options.interleavePages,

      pages
    };
  }

  /**
   * 取得單位換算後的線條寬度。
   *
   * jsPDF 的線寬通常使用 pt，
   * 此方法提供 mm 與 pt 的轉換。
   */
  mmToPt(value) {
    return value / MM_PER_PT;
  }

  ptToMm(value) {
    return value * MM_PER_PT;
  }
}

/**
 * 建立 PDF 版面配置器。
 */
export function createPDFLayout(options = {}) {
  return new PDFLayout(options);
}

/**
 * 快速建立文件配置。
 */
export function createDocumentLayout(
  puzzles,
  options = {}
) {
  const layout = new PDFLayout(options);

  return layout.createDocumentLayout(puzzles);
}
