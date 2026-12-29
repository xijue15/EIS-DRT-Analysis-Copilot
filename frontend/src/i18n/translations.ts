import { Language } from '../types';

export interface Translations {
  brandTitle: string;
  brandAccent: string;
  workbenchTab: string;
  reportTab: string;
  reportReady: string;
  backendOnline: string;
  backendOffline: string;
  llmConfigured: string;
  llmServerDefault: string;
  llmUnconfigured: string;
  copilotToggle: string;
  resetBtn: string;
  step1Title: string;
  step2Title: string;
  step3Title: string;
  step4Title: string;
  pastePlaceholder: string;
  dropFileLabel: string;
  loadSample: string;
  imagSignLabel: string;
  inspectTitle: string;
  applyRecommended: string;
  inspectDetails: string;
  pointsLabel: string;
  freqRangeLabel: string;
  noiseLabel: string;
  inductiveTailLabel: string;
  signOk: string;
  signFlipSuggested: string;
  cvTypeLabel: string;
  cvAutoGroup: string;
  cvManual: string;
  regParamLabel: string;
  advancedParams: string;
  moreContext: string;
  inductUsedLabel: string;
  induct0: string;
  induct1: string;
  induct2: string;
  rbfTypeLabel: string;
  derUsedLabel: string;
  dataUsedLabel: string;
  shapeControlLabel: string;
  coeffLabel: string;
  computeDRT: string;
  checkSensitivity: string;
  centersGuessLabel: string;
  clickToAddHint: string;
  autoPeaks: string;
  fitPeaks: string;
  cellTypePlaceholder: string;
  tempPlaceholder: string;
  socPlaceholder: string;
  statePlaceholder: string;
  cyclePlaceholder: string;
  acAmpPlaceholder: string;
  dcBiasPlaceholder: string;
  notesPlaceholder: string;
  nyquistTitle: string;
  nyquistTab: string;
  residualsTab: string;
  rawDataTag: string;
  drtTitle: string;
  exportDrtCsv: string;
  exportPeaksCsv: string;
  showSensitivity: string;
  awaitingDataTitle: string;
  awaitingDRT: string;
  deconvTitle: string;
  detailedTable: string;
  hideTable: string;
  peakCol: string;
  heightCol: string;
  fwhmCol: string;
  areaCol: string;
  areaShort: string;
  shareCol: string;
  fitQualityR2: string;
  relL2Err: string;
  totalRp: string;
  stabilityTitle: string;
  copilotTitle: string;
  starterFullWorkflow: string;
  starterAutoDrt: string;
  starterReport: string;
  copilotPlaceholder: string;
  setupLlmLink: string;
  sendBtn: string;
  stopBtn: string;
  clearChatBtn: string;
  llmModalTitle: string;
  llmModalSub: string;
  presetsLabel: string;
  baseUrlLabel: string;
  apiKeyLabel: string;
  modelLabel: string;
  temperatureLabel: string;
  maxTokensLabel: string;
  maxTokensPlaceholder: string;
  enableThinkingLabel: string;
  useToolsLabel: string;
  storageModeLabel: string;
  storageLocal: string;
  storageSession: string;
  testConnection: string;
  testingConnection: string;
  saveSettings: string;
  clearSettings: string;
  cancelBtn: string;
  reportEmptyTitle: string;
  generateReportNow: string;
  exportHtml: string;
  exportMd: string;
  printPdf: string;
  fig1Caption: string;
  fig2Caption: string;
  attachedFigures: string;
  peakTableCaption: string;
  errUpload: string;
  errDrt: string;
  errSens: string;
  errAutoPeak: string;
  errPeakInput: string;
  errPeakFit: string;
  errNeedData: string;
  stable: string;
  moderate: string;
  unstable: string;
  noiseLow: string;
  noiseModerate: string;
  noiseHigh: string;
  yes: string;
  no: string;
}

export const TRANSLATIONS: Record<Language, Translations> = {
  zh: {
    brandTitle: 'EIS-DRT',
    brandAccent: '洞察引擎',
    workbenchTab: '工作台',
    reportTab: '报告',
    reportReady: '已生成',
    backendOnline: '系统运行中',
    backendOffline: '后端离线',
    llmConfigured: '自定义模型',
    llmServerDefault: '服务端默认',
    llmUnconfigured: '配置模型',
    copilotToggle: 'Copilot',
    resetBtn: '重置',
    step1Title: '数据获取',
    step2Title: '求解器参数',
    step3Title: '峰解卷积',
    step4Title: '电化学背景信息',
    pastePlaceholder: "粘贴 Freq, Z', Z''...",
    dropFileLabel: '上传 .csv / .txt / .z',
    loadSample: '示例数据',
    imagSignLabel: '虚部符号',
    inspectTitle: '数据体检',
    applyRecommended: '应用建议',
    inspectDetails: '详情',
    pointsLabel: '点',
    freqRangeLabel: '频段',
    noiseLabel: '噪声',
    inductiveTailLabel: '感抗尾',
    signOk: '符号正常',
    signFlipSuggested: '建议翻转',
    cvTypeLabel: '正则化策略',
    cvAutoGroup: '自动',
    cvManual: 'custom',
    regParamLabel: 'λ',
    advancedParams: '高级',
    moreContext: '更多',
    inductUsedLabel: '高频电感处理',
    induct0: '0 — 忽略电感',
    induct1: '1 — 联合拟合 L',
    induct2: '2 — 剔除感抗点',
    rbfTypeLabel: '基函数 (RBF)',
    derUsedLabel: '导数阶数',
    dataUsedLabel: '数据分量',
    shapeControlLabel: '形状控制',
    coeffLabel: '系数 / FWHM',
    computeDRT: '计算 DRT',
    checkSensitivity: 'λ 稳定性',
    centersGuessLabel: '峰位 (log₁₀ τ)',
    clickToAddHint: '点击图谱',
    autoPeaks: '自动寻峰',
    fitPeaks: '拟合峰',
    cellTypePlaceholder: '电池类型',
    tempPlaceholder: '温度',
    socPlaceholder: 'SOC %',
    statePlaceholder: '状态',
    cyclePlaceholder: '循环',
    acAmpPlaceholder: '交流幅值 (mV)',
    dcBiasPlaceholder: '直流偏置',
    notesPlaceholder: '备注...',
    nyquistTitle: 'Nyquist 阻抗图',
    nyquistTab: 'Nyquist',
    residualsTab: '残差',
    rawDataTag: '原始数据',
    drtTitle: 'DRT 分布图',
    exportDrtCsv: 'CSV',
    exportPeaksCsv: '分峰 CSV',
    showSensitivity: 'λ/10 & 10λ',
    awaitingDataTitle: '导入 EIS 数据开始分析',
    awaitingDRT: '等待计算 DRT',
    deconvTitle: '解卷积结果',
    detailedTable: '详细表',
    hideTable: '收起',
    peakCol: '峰',
    heightCol: '峰高 (Ω)',
    fwhmCol: 'FWHM (dec)',
    areaCol: '面积 / Rᵢ (Ω)',
    areaShort: '面积',
    shareCol: '占比',
    fitQualityR2: '拟合优度',
    relL2Err: 'Rel. L2',
    totalRp: 'Rₚ',
    stabilityTitle: 'λ 稳定性',
    copilotTitle: 'Copilot',
    starterFullWorkflow: '一键全流程分析',
    starterAutoDrt: '自动选参求解 DRT',
    starterReport: '生成机理分析报告',
    copilotPlaceholder: '输入需求或追问...',
    setupLlmLink: '请先配置 LLM 模型 →',
    sendBtn: '发送',
    stopBtn: '停止',
    clearChatBtn: '清空',
    llmModalTitle: 'LLM 模型配置',
    llmModalSub: 'OpenAI 兼容接口，密钥仅存于浏览器。',
    presetsLabel: '预设',
    baseUrlLabel: 'Base URL',
    apiKeyLabel: 'API Key',
    modelLabel: 'Model',
    temperatureLabel: 'Temperature',
    maxTokensLabel: 'Max Tokens',
    maxTokensPlaceholder: '留空默认',
    enableThinkingLabel: 'Thinking 模式',
    useToolsLabel: 'Function Calling 工具调用',
    storageModeLabel: '保存位置',
    storageLocal: 'localStorage (持久)',
    storageSession: 'sessionStorage (当前标签页)',
    testConnection: '测试连接',
    testingConnection: '测试中...',
    saveSettings: '保存',
    clearSettings: '清除',
    cancelBtn: '取消',
    reportEmptyTitle: '暂无分析报告',
    generateReportNow: '生成报告',
    exportHtml: '导出 HTML',
    exportMd: 'Markdown',
    printPdf: '打印 / PDF',
    fig1Caption: '图 1. Nyquist 阻抗谱与 DRT 重构拟合',
    fig2Caption: '图 2. DRT 分布与多高斯分峰拟合',
    attachedFigures: '图谱',
    peakTableCaption: '表 1. 分峰定量参数汇总',
    errUpload: '上传失败',
    errDrt: 'DRT 计算失败',
    errSens: 'λ 稳定性检查失败',
    errAutoPeak: '自动寻峰失败',
    errPeakInput: '请输入峰位置',
    errPeakFit: '峰拟合失败',
    errNeedData: '请先导入 EIS 数据',
    stable: '稳定',
    moderate: '中度',
    unstable: '不稳定',
    noiseLow: '低',
    noiseModerate: '中',
    noiseHigh: '高',
    yes: '有',
    no: '无',
  },
  en: {
    brandTitle: 'EIS-DRT',
    brandAccent: 'Insight Engine',
    workbenchTab: 'Workbench',
    reportTab: 'Report',
    reportReady: 'Ready',
    backendOnline: 'System Active',
    backendOffline: 'Offline',
    llmConfigured: 'Custom LLM',
    llmServerDefault: 'Server Default',
    llmUnconfigured: 'Model',
    copilotToggle: 'Copilot',
    resetBtn: 'Reset',
    step1Title: 'Data Acquisition',
    step2Title: 'Solver Params',
    step3Title: 'Peak Deconv',
    step4Title: 'Context',
    pastePlaceholder: "Paste Freq, Z', Z''...",
    dropFileLabel: 'Upload .csv / .txt / .z',
    loadSample: 'Sample',
    imagSignLabel: 'Imag Sign',
    inspectTitle: 'Diagnostics',
    applyRecommended: 'Apply',
    inspectDetails: 'Details',
    pointsLabel: 'pts',
    freqRangeLabel: 'Band',
    noiseLabel: 'Noise',
    inductiveTailLabel: 'Inductive',
    signOk: 'Sign OK',
    signFlipSuggested: 'Flip Suggested',
    cvTypeLabel: 'Regularization',
    cvAutoGroup: 'Auto',
    cvManual: 'custom',
    regParamLabel: 'λ',
    advancedParams: 'Advanced',
    moreContext: 'More',
    inductUsedLabel: 'Inductance Mode',
    induct0: '0 — Ignore L',
    induct1: '1 — Fit L',
    induct2: '2 — Drop Inductive',
    rbfTypeLabel: 'RBF Basis',
    derUsedLabel: 'Derivative',
    dataUsedLabel: 'Data Mode',
    shapeControlLabel: 'Shape Control',
    coeffLabel: 'Coeff / FWHM',
    computeDRT: 'Compute DRT',
    checkSensitivity: 'λ Stability',
    centersGuessLabel: 'Peaks (log₁₀ τ)',
    clickToAddHint: 'Click plot',
    autoPeaks: 'Auto',
    fitPeaks: 'Fit Peaks',
    cellTypePlaceholder: 'Chemistry',
    tempPlaceholder: 'Temp',
    socPlaceholder: 'SOC %',
    statePlaceholder: 'State',
    cyclePlaceholder: 'Cycle',
    acAmpPlaceholder: 'AC (mV)',
    dcBiasPlaceholder: 'DC Bias',
    notesPlaceholder: 'Notes...',
    nyquistTitle: 'Nyquist Plot',
    nyquistTab: 'Nyquist',
    residualsTab: 'Residuals',
    rawDataTag: 'Raw',
    drtTitle: 'DRT Distribution',
    exportDrtCsv: 'CSV',
    exportPeaksCsv: 'Peaks CSV',
    showSensitivity: 'λ/10 & 10λ',
    awaitingDataTitle: 'Import EIS data to start',
    awaitingDRT: 'Awaiting DRT',
    deconvTitle: 'Deconvolution',
    detailedTable: 'Details',
    hideTable: 'Hide',
    peakCol: 'P',
    heightCol: 'Height (Ω)',
    fwhmCol: 'FWHM (dec)',
    areaCol: 'Area / Rᵢ (Ω)',
    areaShort: 'Area',
    shareCol: 'Share',
    fitQualityR2: 'Fit Quality',
    relL2Err: 'Rel. L2',
    totalRp: 'Rₚ',
    stabilityTitle: 'λ Stability',
    copilotTitle: 'Copilot',
    starterFullWorkflow: 'Run full workflow',
    starterAutoDrt: 'Auto-select λ & solve DRT',
    starterReport: 'Generate analysis report',
    copilotPlaceholder: 'Ask Copilot...',
    setupLlmLink: 'Configure LLM model →',
    sendBtn: 'Send',
    stopBtn: 'Stop',
    clearChatBtn: 'Clear',
    llmModalTitle: 'LLM Settings',
    llmModalSub: 'OpenAI-compatible endpoint. Keys stay in your browser.',
    presetsLabel: 'Presets',
    baseUrlLabel: 'Base URL',
    apiKeyLabel: 'API Key',
    modelLabel: 'Model',
    temperatureLabel: 'Temperature',
    maxTokensLabel: 'Max Tokens',
    maxTokensPlaceholder: 'Default',
    enableThinkingLabel: 'Thinking mode',
    useToolsLabel: 'Function Calling tools',
    storageModeLabel: 'Storage',
    storageLocal: 'localStorage (persist)',
    storageSession: 'sessionStorage (tab)',
    testConnection: 'Test',
    testingConnection: 'Testing...',
    saveSettings: 'Save',
    clearSettings: 'Clear',
    cancelBtn: 'Cancel',
    reportEmptyTitle: 'No report yet',
    generateReportNow: 'Generate report',
    exportHtml: 'Export HTML',
    exportMd: 'Markdown',
    printPdf: 'Print / PDF',
    fig1Caption: 'Fig. 1. Nyquist spectrum and DRT fit',
    fig2Caption: 'Fig. 2. DRT distribution and peak deconvolution',
    attachedFigures: 'Figures',
    peakTableCaption: 'Table 1. Peak fitting summary',
    errUpload: 'Upload failed',
    errDrt: 'DRT run failed',
    errSens: 'Stability check failed',
    errAutoPeak: 'Auto peak detection failed',
    errPeakInput: 'Enter peak positions',
    errPeakFit: 'Peak fit failed',
    errNeedData: 'Import EIS data first',
    stable: 'Stable',
    moderate: 'Moderate',
    unstable: 'Unstable',
    noiseLow: 'Low',
    noiseModerate: 'Mod',
    noiseHigh: 'High',
    yes: 'Yes',
    no: 'No',
  },
};
