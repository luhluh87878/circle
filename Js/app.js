/**
 * Slitherlink Generator - Application Controller
 *
 * 負責：
 * - 讀取使用者設定
 * - 管理 Web Worker
 * - 顯示生成進度
 * - 管理題目結果
 * - 預覽題目與解答
 * - 匯出 PDF
 *
 * 本檔案不負責實際的迴路生成與解題演算。
 */

import {
  APP_CONFIG,
  BOARD_CONFIG,
  DENSITY_CONFIG,
  GENERATION_CONFIG,
  WORKER_CONFIG,
  WORKER_MESSAGE,
  GENERATOR_STATUS,
  ERROR_CODE,
  createGenerationSettings
} from "./config.js";

import {
  SlitherlinkRenderer
} from "./output/renderer.js";

import {
  PDFExporter
} from "./output/pdf-export.js";

const SELECTORS = Object.freeze({
  width: "#board-width",
  height: "#board-height",
  density: "#density",
  count: "#puzzle-count",
  seed: "#random-seed",

  generateButton: "#generate-button",
  cancelButton: "#cancel-button",
  exportButton: "#export-button",

  progress: "#generation-progress",
  progressBar: "#progress-bar",
  progressText: "#progress-text",
  status: "#generation-status",

  resultCount: "#result-count",
  resultList: "#result-list",

  preview: "#puzzle-preview",
  previewTitle: "#preview-title",

  error: "#error-message",

  settingsPanel: "#settings-panel",
  resultPanel: "#result-panel",

  paper: "#pdf-paper",
  orientation: "#pdf-orientation",

  showName: "#show-name-field",
  showDate: "#show-date-field",
  showSeed: "#show-seed-field"
});

const STATUS_LABELS = Object.freeze({
  [GENERATOR_STATUS.IDLE]: "等待生成",

  [GENERATOR_STATUS.INITIALIZING]: "正在初始化",

  [GENERATOR_STATUS.GENERATING_LOOP]: "正在生成封閉迴路",

  [GENERATOR_STATUS.GENERATING_CLUES]: "正在產生題目線索",

  [GENERATOR_STATUS.VERIFYING]: "正在確認唯一解",

  [GENERATOR_STATUS.VALIDATING]: "正在進行最終驗證",

  [GENERATOR_STATUS.EXPORTING]: "正在輸出",

  [GENERATOR_STATUS.COMPLETE]: "生成完成",

  [GENERATOR_STATUS.FAILED]: "生成失敗",

  [GENERATOR_STATUS.CANCELLED]: "已取消"
});

export class SlitherlinkApp {
  constructor(options = {}) {
    this.options = {
      workerUrl: WORKER_CONFIG.SCRIPT_URL,

      workerEnabled: WORKER_CONFIG.ENABLED,

      ...options
    };

    this.elements = {};

    this.worker = null;

    this.renderer = new SlitherlinkRenderer();

    this.pdfExporter = null;

    this.results = [];

    this.selectedPuzzleIndex = 0;

    this.currentTaskId = null;

    this.running = false;

    this.initialized = false;

    this.progress = {
      completed: 0,
      requested: 0,
      percentage: 0,
      phase: "IDLE"
    };

    this.bindings = [];
  }

  /**
   * 初始化應用程式。
   */
  init() {
    if (this.initialized) {
      return this;
    }

    this.cacheElements();

    this.bindEvents();

    this.initializeDefaults();

    this.setStatus(GENERATOR_STATUS.IDLE);

    this.updateButtons();

    this.initialized = true;

    return this;
  }

  /**
   * 快取 DOM 元素。
   */
  cacheElements() {
    for (const [key, selector] of Object.entries(SELECTORS)) {
      this.elements[key] =
        document.querySelector(selector);
    }
  }

  /**
   * 註冊事件並保存解除綁定函式。
   */
  bindEvent(element, eventName, callback) {
    if (!element) {
      return;
    }

    element.addEventListener(
      eventName,
      callback
    );

    this.bindings.push(() => {
      element.removeEventListener(
        eventName,
        callback
      );
    });
  }

  /**
   * 綁定使用者操作。
   */
  bindEvents() {
    this.bindEvent(
      this.elements.generateButton,
      "click",
      () => this.startGeneration()
    );

    this.bindEvent(
      this.elements.cancelButton,
      "click",
      () => this.cancelGeneration()
    );

    this.bindEvent(
      this.elements.exportButton,
      "click",
      () => this.exportPDF()
    );

    this.bindEvent(
      this.elements.width,
      "change",
      () => this.validateCurrentSettings()
    );

    this.bindEvent(
      this.elements.height,
      "change",
      () => this.validateCurrentSettings()
    );

    this.bindEvent(
      this.elements.count,
      "change",
      () => this.validateCurrentSettings()
    );

    this.bindEvent(
      this.elements.density,
      "change",
      () => this.validateCurrentSettings()
    );
  }

  /**
   * 設定預設值。
   */
  initializeDefaults() {
    this.setInputValue(
      this.elements.width,
      BOARD_CONFIG.DEFAULT_WIDTH
    );

    this.setInputValue(
      this.elements.height,
      BOARD_CONFIG.DEFAULT_HEIGHT
    );

    this.setInputValue(
      this.elements.density,
      DENSITY_CONFIG.DEFAULT
    );

    this.setInputValue(
      this.elements.count,
      GENERATION_CONFIG.DEFAULT_COUNT
    );

    this.setInputValue(
      this.elements.paper,
      PDF_CONFIG_DEFAULTS.paper
    );

    this.setInputValue(
      this.elements.orientation,
      PDF_CONFIG_DEFAULTS.orientation
    );

    this.setCheckboxValue(
      this.elements.showName,
      true
    );

    this.setCheckboxValue(
      this.elements.showDate,
      true
    );

    this.setCheckboxValue(
      this.elements.showSeed,
      false
    );

    this.clearResults();

    this.updateProgress(0, "等待開始");
  }

  /**
   * 設定表單值。
   */
  setInputValue(element, value) {
    if (element) {
      element.value = String(value);
    }
  }

  /**
   * 設定核取方塊。
   */
  setCheckboxValue(element, value) {
    if (element) {
      element.checked = Boolean(value);
    }
  }

  /**
   * 讀取數字輸入。
   */
  readNumber(element, fallback) {
    if (!element) {
      return fallback;
    }

    const value = Number(element.value);

    return Number.isFinite(value)
      ? value
      : fallback;
  }

  /**
   * 取得目前生成設定。
   */
  getGenerationSettings() {
    const width = this.readNumber(
      this.elements.width,
      BOARD_CONFIG.DEFAULT_WIDTH
    );

    const height = this.readNumber(
      this.elements.height,
      BOARD_CONFIG.DEFAULT_HEIGHT
    );

    const count = this.readNumber(
      this.elements.count,
      GENERATION_CONFIG.DEFAULT_COUNT
    );

    const density =
      this.elements.density?.value ??
      DENSITY_CONFIG.DEFAULT;

    const rawSeed =
      this.elements.seed?.value?.trim() ?? "";

    let seed = null;

    if (rawSeed !== "") {
      if (!/^\d+$/.test(rawSeed)) {
        throw new Error(ERROR_CODE.INVALID_SEED);
      }

      seed = Number(rawSeed);
    }

    return {
      width,
      height,
      count,
      density,
      seed
    };
  }

  /**
   * 驗證目前設定。
   */
  validateCurrentSettings() {
    try {
      const settings =
        this.getGenerationSettings();

      const validation =
        createGenerationSettings(settings);

      if (!validation.valid) {
        this.showError(
          validation.errors.join("、")
        );

        return false;
      }

      this.clearError();

      return true;
    } catch (error) {
      this.showError(error.message);

      return false;
    }
  }

  /**
   * 建立唯一任務識別碼。
   */
  createTaskId() {
    if (
      globalThis.crypto &&
      typeof globalThis.crypto.randomUUID === "function"
    ) {
      return globalThis.crypto.randomUUID();
    }

    return [
      Date.now(),
      Math.floor(Math.random() * 0xFFFFFFFF)
    ].join("-");
  }

  /**
   * 建立 Web Worker。
   */
  createWorker() {
    if (!this.options.workerEnabled) {
      throw new Error(
        "Web Worker is disabled."
      );
    }

    if (!("Worker" in globalThis)) {
      throw new Error(
        "This browser does not support Web Worker."
      );
    }

    const worker = new Worker(
      this.options.workerUrl,
      {
        type: "module"
      }
    );

    worker.addEventListener(
      "message",
      event => this.handleWorkerMessage(event.data)
    );

    worker.addEventListener(
      "error",
      event => {
        this.handleWorkerError(
          event.message || "Worker execution error."
        );
      }
    );

    worker.addEventListener(
      "messageerror",
      () => {
        this.handleWorkerError(
          "Unable to read Worker message."
        );
      }
    );

    return worker;
  }

  /**
   * 開始生成。
   */
  startGeneration() {
    if (this.running) {
      return;
    }

    this.clearError();

    let settings;

    try {
      settings = this.getGenerationSettings();
    } catch (error) {
      this.showError(error.message);
      return;
    }

    const validation =
      createGenerationSettings(settings);

    if (!validation.valid) {
      this.showError(
        validation.errors.join("、")
      );

      return;
    }

    if (!this.validateCurrentSettings()) {
      return;
    }

    try {
      this.worker = this.createWorker();
    } catch (error) {
      this.showError(error.message);
      return;
    }

    this.running = true;

    this.results = [];

    this.selectedPuzzleIndex = 0;

    this.currentTaskId = this.createTaskId();

    this.progress = {
      completed: 0,
      requested: settings.count,
      percentage: 0,
      phase: "INITIALIZING"
    };

    this.clearResults();

    this.setStatus(
      GENERATOR_STATUS.INITIALIZING
    );

    this.updateProgress(
      0,
      "正在初始化生成器"
    );

    this.updateButtons();

    this.setSettingsDisabled(true);

    this.worker.postMessage({
      type: WORKER_MESSAGE.START,

      taskId: this.currentTaskId,

      settings: {
        ...settings,

        stopOnFailure:
          true,

        allowPartialResults:
          true
      }
    });
  }

  /**
   * 接收 Worker 訊息。
   */
  handleWorkerMessage(message) {
    if (!message || typeof message !== "object") {
      return;
    }

    if (
      message.taskId !== this.currentTaskId
    ) {
      return;
    }

    switch (message.type) {
      case WORKER_MESSAGE.PROGRESS:
        this.handleProgress(
          message.progress
        );
        break;

      case WORKER_MESSAGE.COMPLETE:
        this.handleComplete(
          message.result
        );
        break;

      case WORKER_MESSAGE.ERROR:
        this.handleFailure(
          message.message,
          message.result
        );
        break;

      case WORKER_MESSAGE.CANCELLED:
        this.handleCancelled(
          message.result
        );
        break;

      default:
        break;
    }
  }

  /**
   * 更新生成進度。
   */
  handleProgress(progress = {}) {
    if (!this.running) {
      return;
    }

    const completed =
      progress.completed ??
      this.progress.completed;

    const requested =
      progress.requested ??
      this.progress.requested;

    const percentage =
      requested > 0
        ? Math.min(
            100,
            Math.round(
              completed / requested * 100
            )
          )
        : 0;

    this.progress = {
      ...this.progress,
      ...progress,
      completed,
      requested,
      percentage
    };

    if (progress.status) {
      this.setStatus(progress.status);
    }

    const phaseLabels = {
      INITIALIZING: "正在初始化",

      GENERATING_LOOP: "正在生成封閉迴路",

      GENERATING_CLUES: "正在配置線索",

      VERIFYING: "正在搜尋唯一解",

      VALIDATING: "正在驗證題目",

      CANCELLING: "正在取消"
    };

    this.updateProgress(
      percentage,
      phaseLabels[progress.phase] ??
        STATUS_LABELS[progress.status] ??
        "正在處理"
    );
  }

  /**
   * 生成完成。
   */
  handleComplete(result) {
    if (!this.running) {
      return;
    }

    this.running = false;

    this.results =
      Array.isArray(result?.puzzles)
        ? result.puzzles
        : [];

    this.setStatus(
      GENERATOR_STATUS.COMPLETE
    );

    this.updateProgress(
      100,
      `完成 ${this.results.length} 道題目`
    );

    this.renderResults();

    this.setSettingsDisabled(false);

    this.terminateWorker();

    this.updateButtons();

    if (
      result?.failedCount > 0
    ) {
      this.showError(
        `部分題目未能成功生成，共成功 ${this.results.length} 題。`
      );
    }
  }

  /**
   * 生成失敗。
   */
  handleFailure(message, result = null) {
    this.running = false;

    if (result?.puzzles) {
      this.results = result.puzzles;
      this.renderResults();
    }

    this.setStatus(
      GENERATOR_STATUS.FAILED
    );

    this.showError(
      message || "題目生成失敗。"
    );

    this.setSettingsDisabled(false);

    this.terminateWorker();

    this.updateButtons();
  }

  /**
   * 生成取消。
   */
  handleCancelled(result = null) {
    this.running = false;

    if (result?.puzzles) {
      this.results = result.puzzles;
      this.renderResults();
    }

    this.setStatus(
      GENERATOR_STATUS.CANCELLED
    );

    this.updateProgress(
      this.progress.percentage,
      "生成已取消"
    );

    this.setSettingsDisabled(false);

    this.terminateWorker();

    this.updateButtons();
  }

  /**
   * Worker 發生錯誤。
   */
  handleWorkerError(message) {
    if (!this.running) {
      return;
    }

    this.running = false;

    this.setStatus(
      GENERATOR_STATUS.FAILED
    );

    this.showError(message);

    this.setSettingsDisabled(false);

    this.terminateWorker();

    this.updateButtons();
  }

  /**
   * 取消生成。
   */
  cancelGeneration() {
    if (!this.running || !this.worker) {
      return;
    }

    this.worker.postMessage({
      type: WORKER_MESSAGE.CANCEL,

      taskId: this.currentTaskId
    });

    this.setStatus(
      GENERATOR_STATUS.CANCELLED
    );

    this.updateProgress(
      this.progress.percentage,
      "正在取消生成"
    );

    /**
     * Worker 若無法及時回應，直接終止，
     * 避免取消操作一直卡住。
     */
    this.worker.terminate();

    this.running = false;

    this.worker = null;

    this.currentTaskId = null;

    this.setSettingsDisabled(false);

    this.updateButtons();
  }

  /**
   * 終止 Worker。
   */
  terminateWorker() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    this.currentTaskId = null;
  }

  /**
   * 清空結果。
   */
  clearResults() {
    this.results = [];

    this.selectedPuzzleIndex = 0;

    if (this.elements.resultList) {
      this.elements.resultList.replaceChildren();
    }

    if (this.elements.preview) {
      this.elements.preview.replaceChildren();
    }

    if (this.elements.resultCount) {
      this.elements.resultCount.textContent = "0";
    }

    if (this.elements.previewTitle) {
      this.elements.previewTitle.textContent = "";
    }

    this.updateButtons();
  }

  /**
   * 顯示所有生成結果。
   */
  renderResults() {
    const container =
      this.elements.resultList;

    if (!container) {
      return;
    }

    container.replaceChildren();

    this.results.forEach((puzzle, index) => {
      const item = document.createElement("button");

      item.type = "button";

      item.className = "result-item";

      item.dataset.index = String(index);

      item.textContent =
        `題目 ${index + 1} · ${puzzle.width} × ${puzzle.height}`;

      item.addEventListener("click", () => {
        this.selectPuzzle(index);
      });

      container.appendChild(item);
    });

    if (this.elements.resultCount) {
      this.elements.resultCount.textContent =
        String(this.results.length);
    }

    if (this.results.length > 0) {
      this.selectPuzzle(0);
    }

    this.updateButtons();
  }

  /**
   * 選擇預覽題目。
   */
  selectPuzzle(index) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.results.length
    ) {
      return;
    }

    this.selectedPuzzleIndex = index;

    const puzzle = this.results[index];

    const container =
      this.elements.preview;

    if (container) {
      const svg = this.renderer.renderPuzzle(
        puzzle,
        {
          title: `Puzzle ${index + 1}`
        }
      );

      this.renderer.mount(
        svg,
        container
      );
    }

    if (this.elements.previewTitle) {
      this.elements.previewTitle.textContent =
        `題目 ${index + 1} · ${puzzle.width} × ${puzzle.height}`;
    }

    const items =
      this.elements.resultList?.querySelectorAll(
        ".result-item"
      );

    items?.forEach((item, itemIndex) => {
      item.classList.toggle(
        "active",
        itemIndex === index
      );

      item.setAttribute(
        "aria-pressed",
        String(itemIndex === index)
      );
    });
  }

  /**
   * 匯出 PDF。
   */
  async exportPDF() {
    if (this.running) {
      return;
    }

    if (this.results.length === 0) {
      this.showError(
        "目前沒有可匯出的題目。"
      );

      return;
    }

    this.clearError();

    const paper =
      this.elements.paper?.value ??
      PDF_CONFIG_DEFAULTS.paper;

    const orientation =
      this.elements.orientation?.value ??
      PDF_CONFIG_DEFAULTS.orientation;

    const showName =
      this.elements.showName?.checked ?? true;

    const showDate =
      this.elements.showDate?.checked ?? true;

    const showSeed =
      this.elements.showSeed?.checked ?? false;

    try {
      this.pdfExporter = new PDFExporter({
        paper,

        orientation,

        showNameField: showName,

        showDateField: showDate,

        showSeed,

        interleavePages: true,

        alignPuzzleAndSolution: true,

        filename: "slitherlink-puzzles.pdf"
      });

      this.setStatus(
        GENERATOR_STATUS.EXPORTING
      );

      this.updateButtons();

      const result =
        await this.pdfExporter.export(
          this.results,
          {
            filename: "slitherlink-puzzles.pdf",

            onProgress: progress => {
              this.updateProgress(
                progress.percentage,
                `正在輸出 PDF：${progress.completed}/${progress.total}`
              );
            }
          }
        );

      if (!result.success) {
        throw new Error(
          result.error || "PDF export failed."
        );
      }

      this.setStatus(
        GENERATOR_STATUS.COMPLETE
      );

      this.updateProgress(
        100,
        `PDF 已輸出，共 ${result.pageCount} 頁`
      );
    } catch (error) {
      this.showError(error.message);

      this.setStatus(
        GENERATOR_STATUS.FAILED
      );
    } finally {
      this.pdfExporter = null;

      this.updateButtons();
    }
  }

  /**
   * 更新進度條。
   */
  updateProgress(percentage, message) {
    const safePercentage = Math.max(
      0,
      Math.min(100, Number(percentage) || 0)
    );

    if (this.elements.progressBar) {
      this.elements.progressBar.style.width =
        `${safePercentage}%`;

      this.elements.progressBar.setAttribute(
        "aria-valuenow",
        String(safePercentage)
      );
    }

    if (this.elements.progress) {
      this.elements.progress.value =
        safePercentage;
    }

    if (this.elements.progressText) {
      this.elements.progressText.textContent =
        message;
    }
  }

  /**
   * 更新狀態文字。
   */
  setStatus(status) {
    if (this.elements.status) {
      this.elements.status.textContent =
        STATUS_LABELS[status] ?? status;
    }

    this.currentStatus = status;
  }

  /**
   * 顯示錯誤訊息。
   */
  showError(message) {
    const element = this.elements.error;

    if (!element) {
      return;
    }

    element.textContent = String(message);

    element.hidden = false;
  }

  /**
   * 清除錯誤訊息。
   */
  clearError() {
    const element = this.elements.error;

    if (!element) {
      return;
    }

    element.textContent = "";

    element.hidden = true;
  }

  /**
   * 鎖定或解鎖設定區。
   */
  setSettingsDisabled(disabled) {
    const panel =
      this.elements.settingsPanel;

    if (!panel) {
      return;
    }

    panel
      .querySelectorAll("input, select, button")
      .forEach(element => {
        element.disabled = disabled;
      });
  }

  /**
   * 更新按鈕狀態。
   */
  updateButtons() {
    if (this.elements.generateButton) {
      this.elements.generateButton.disabled =
        this.running;
    }

    if (this.elements.cancelButton) {
      this.elements.cancelButton.disabled =
        !this.running;
    }

    if (this.elements.exportButton) {
      this.elements.exportButton.disabled =
        this.running ||
        this.results.length === 0;
    }
  }

  /**
   * 銷毀應用程式。
   */
  destroy() {
    if (this.running) {
      this.cancelGeneration();
    }

    this.terminateWorker();

    for (const unbind of this.bindings) {
      unbind();
    }

    this.bindings = [];

    this.initialized = false;
  }
}

/**
 * PDF 預設值。
 */
const PDF_CONFIG_DEFAULTS = Object.freeze({
  paper: "A4",
  orientation: "portrait"
});

/**
 * 建立應用程式實例。
 */
export function createApp(options = {}) {
  return new SlitherlinkApp(options);
}

/**
 * 啟動應用程式。
 */
export function initializeApp(options = {}) {
  const app = createApp(options);

  app.init();

  return app;
}

/**
 * 頁面載入後自動啟動。
 */
if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        globalThis.slitherlinkApp =
          initializeApp();
      },
      { once: true }
    );
  } else {
    globalThis.slitherlinkApp =
      initializeApp();
  }
}
