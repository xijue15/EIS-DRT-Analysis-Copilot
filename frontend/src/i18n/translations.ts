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
  drtFitTag: string;
  drtTitle: string;
  drtSub: string;
  exportDrtCsv: string;
  exportPeaksCsv: string;
  showSensitivity: string;
  awaitingDataTitle: string;
  awaitingDataDesc: string;
  awaitingDRT: string;
  deconvTitle: string;
  peakCol: string;
  heightCol: string;
  fwhmCol: string;
  areaCol: string;
  shareCol: string;
  fitQualityR2: string;
  relL2Err: string;
  totalRp: string;
  stabilityTitle: string;
  copilotTitle: string;
  copilotSubtitle: string;
  quickFullWorkflow: string;
  quickInspectAndSelect: string;
  quickSensitivity: string;
  quickAutoFit: string;
  quickReport: string;
  copilotEmptyTitle: string;
  copilotEmptyDesc: string;
  copilotPlaceholder: string;
  copilotNoLlmBanner: string;
  openSettings: string;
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
  reportEmptyDesc: string;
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
    brandAccent: 'Copilot',
    workbenchTab: '分析工作台',
    reportTab: '分析报告',
    reportReady: '已生成',
    backendOnline: '后端就绪',
    backendOffline: '后端离线',
    llmConfigured: '自定义模型',
    llmServerDefault: '服务端默认模型',
    llmUnconfigured: '未配置 LLM',
    copilotToggle: 'Copilot',
    resetBtn: '重置会话',
    step1Title: '数据导入与诊断',
    step2Title: 'DRT 反演参数',
    step3Title: '多峰解卷积拟合',
    step4Title: '电化学工况背景',
    pastePlaceholder: "粘贴三列数据 (Freq, Z', Z'')，支持逗号/制表符/空格...",
    dropFileLabel: '拖拽或点击上传 .csv / .txt / .z',
    loadSample: '载入示例数据',
    imagSignLabel: '虚部符号修正',
    inspectTitle: '数据体检报告',
    applyRecommended: '应用推荐参数',
    pointsLabel: '点数',
    freqRangeLabel: '频段',
    noiseLabel: '噪声',
    inductiveTailLabel: '感抗尾',
    signOk: '符号正常',
    signFlipSuggested: '建议翻转虚部',
    cvTypeLabel: '正则化策略 (cv_type)',
    cvAutoGroup: '自动选参',
    cvManual: 'custom (手动指定 λ)',
    regParamLabel: '正则化参数 (λ)',
    advancedParams: '高级求解器参数',
    inductUsedLabel: '高频电感处理',
    induct0: '0 — 忽略电感',
    induct1: '1 — 联合拟合电感 L',
    induct2: '2 — 剔除感抗频点',
    rbfTypeLabel: '径向基函数 (RBF)',
    derUsedLabel: '惩罚导数阶数',
    dataUsedLabel: '数据分量',
    shapeControlLabel: '形状控制模式',
    coeffLabel: '形状系数 / FWHM',
    computeDRT: '计算 DRT',
    checkSensitivity: 'λ 稳定性',
    centersGuessLabel: '初始峰位 (log₁₀ τ)',
    clickToAddHint: '点击图谱添加',
    autoPeaks: '自动寻峰',
    fitPeaks: '执行分峰拟合',
    cellTypePlaceholder: '电芯体系 (NCM811/Gr)',
    tempPlaceholder: '温度 (25°C)',
    socPlaceholder: 'SOC (50%)',
    statePlaceholder: '状态 (静置/充放)',
    cyclePlaceholder: '循环 (500圈)',
    acAmpPlaceholder: '幅值 (10 mV)',
    dcBiasPlaceholder: '偏置 (OCV)',
    notesPlaceholder: '补充实验现象、对照条件或假设...',
    nyquistTitle: 'Nyquist 阻抗谱',
    nyquistTab: 'Nyquist',
    residualsTab: '残差',
    rawDataTag: '实验数据',
    drtFitTag: '实验 + DRT 重构',
    drtTitle: 'DRT 弛豫时间分布',
    drtSub: 'γ(ln τ) 与高斯多峰解卷积',
    exportDrtCsv: '导出 DRT CSV',
    exportPeaksCsv: '导出分峰 CSV',
    showSensitivity: '显示 λ/10 & 10λ',
    awaitingDataTitle: '等待导入 EIS 阻抗谱数据',
    awaitingDataDesc: '在左侧上传或粘贴三列数据 (Freq, Z\', Z\'\')，或点击「载入示例数据」立即体验全流程分析。',
    awaitingDRT: '点击左侧「计算 DRT」或交由右侧 Copilot 自动选参求解',
    deconvTitle: '分峰定量指标表',
    peakCol: '峰',
    heightCol: '峰高 (Ω)',
    fwhmCol: 'FWHM (dec)',
    areaCol: '面积 / Rᵢ (Ω)',
    shareCol: '占比',
    fitQualityR2: '拟合优度 R²',
    relL2Err: '相对 L2 误差',
    totalRp: '总极化面积 Rₚ',
    stabilityTitle: '正则化稳定性审计 (λ/10 vs λ vs 10λ)',
    copilotTitle: 'DRT Copilot',
    copilotSubtitle: '全流程智能代理',
    quickFullWorkflow: '一键全流程分析',
    quickInspectAndSelect: '诊断并选最优 λ',
    quickSensitivity: 'λ 稳定性审计',
    quickAutoFit: '自动优化分峰',
    quickReport: '生成完整报告',
    copilotEmptyTitle: '智能电化学分析助手已就绪',
    copilotEmptyDesc: '我会自动检查数据质量、选择合适正则化与电感参数、执行 DRT 求解与稳定性校验、迭代拟合分峰并生成带图机理报告，所有图表与左侧工作台实时同步。',
    copilotPlaceholder: '输入指令或电化学问题，如“这是25°C循环500圈后的NCM811，帮我完整分析”...',
    copilotNoLlmBanner: '尚未配置可用的 LLM 接口，请先填入 API Key 与模型信息。',
    openSettings: '配置模型',
    sendBtn: '发送',
    stopBtn: '停止',
    clearChatBtn: '清空对话',
    llmModalTitle: 'LLM 模型接口配置',
    llmModalSub: '支持任意 OpenAI 兼容端点；密钥仅在浏览器中保存，后端按请求使用且不写入磁盘或日志。',
    presetsLabel: '快速预设模板',
    baseUrlLabel: 'API Base URL',
    apiKeyLabel: 'API Key',
    modelLabel: '模型名称 (Model)',
    temperatureLabel: '温度 (Temperature)',
    maxTokensLabel: '最大输出 Token (可选)',
    maxTokensPlaceholder: '留空使用模型默认值',
    enableThinkingLabel: '启用 Thinking 模式（仅部分模型支持 extra_body）',
    useToolsLabel: '启用 Function Calling 全流程工具调用',
    storageModeLabel: '浏览器保存策略',
    storageLocal: '持久保存 (localStorage)',
    storageSession: '仅当前标签页 (sessionStorage)',
    testConnection: '测试连接',
    testingConnection: '探测中...',
    saveSettings: '保存配置',
    clearSettings: '清除自定义',
    cancelBtn: '取消',
    reportEmptyTitle: '尚未生成机理分析报告',
    reportEmptyDesc: '在右侧 Copilot 中点击「生成完整报告」或「一键全流程分析」，报告将自动嵌入当前 Nyquist 与 DRT 分峰高清图谱。',
    generateReportNow: '立即交由 Copilot 生成报告',
    exportHtml: '导出带图 HTML',
    exportMd: '导出 Markdown',
    printPdf: '打印 / 存为 PDF',
    fig1Caption: '图 1. 实验 Nyquist 阻抗谱与 DRT 正则化重构拟合对比。',
    fig2Caption: '图 2. 弛豫时间分布 γ(ln τ) 与多高斯分峰解卷积结果。',
    attachedFigures: '附件图谱',
    peakTableCaption: '表 1. 多高斯分峰拟合定量参数汇总。',
    errUpload: '数据导入失败',
    errDrt: 'DRT 求解失败',
    errSens: 'λ 稳定性检查失败',
    errAutoPeak: '自动寻峰失败',
    errPeakInput: '请至少输入一个有效的峰位 (log₁₀ τ)',
    errPeakFit: '分峰拟合失败',
    errNeedData: '请先导入 EIS 数据',
    stable: '稳定',
    moderate: '中度敏感',
    unstable: '敏感/不稳定',
    noiseLow: '低',
    noiseModerate: '中',
    noiseHigh: '高',
    yes: '有',
    no: '无',
  },
  en: {
    brandTitle: 'EIS-DRT',
    brandAccent: 'Copilot',
    workbenchTab: 'Workbench',
    reportTab: 'Report',
    reportReady: 'Ready',
    backendOnline: 'Backend Ready',
    backendOffline: 'Offline',
    llmConfigured: 'Custom LLM',
    llmServerDefault: 'Server Default',
    llmUnconfigured: 'LLM Unset',
    copilotToggle: 'Copilot',
    resetBtn: 'Reset',
    step1Title: 'Data & Diagnostics',
    step2Title: 'DRT Solver Params',
    step3Title: 'Peak Deconvolution',
    step4Title: 'Experiment Context',
    pastePlaceholder: "Paste 3 columns (Freq, Z', Z'') separated by comma, tab, or space...",
    dropFileLabel: 'Drop or click to upload .csv / .txt / .z',
    loadSample: 'Load Sample EIS',
    imagSignLabel: 'Imag Sign',
    inspectTitle: 'Data Diagnostics',
    applyRecommended: 'Apply Recommended',
    pointsLabel: 'Points',
    freqRangeLabel: 'Band',
    noiseLabel: 'Noise',
    inductiveTailLabel: 'Inductive',
    signOk: 'Sign OK',
    signFlipSuggested: 'Flip Suggested',
    cvTypeLabel: 'Regularization (cv_type)',
    cvAutoGroup: 'Automatic',
    cvManual: 'custom (Fixed λ)',
    regParamLabel: 'Lambda (λ)',
    advancedParams: 'Advanced Solver Options',
    inductUsedLabel: 'Inductance Handling',
    induct0: '0 — Ignore L',
    induct1: '1 — Fit Inductance L',
    induct2: '2 — Discard Inductive Pts',
    rbfTypeLabel: 'RBF Basis',
    derUsedLabel: 'Derivative Order',
    dataUsedLabel: 'Data Mode',
    shapeControlLabel: 'Shape Control',
    coeffLabel: 'Coeff / FWHM',
    computeDRT: 'Run DRT',
    checkSensitivity: 'λ Stability',
    centersGuessLabel: 'Initial Peaks (log₁₀ τ)',
    clickToAddHint: 'Click chart to add',
    autoPeaks: 'Auto Peaks',
    fitPeaks: 'Fit Peaks',
    cellTypePlaceholder: 'Chemistry (NCM811/Gr)',
    tempPlaceholder: 'Temp (25°C)',
    socPlaceholder: 'SOC (50%)',
    statePlaceholder: 'State (Rest)',
    cyclePlaceholder: 'Cycles (500)',
    acAmpPlaceholder: 'AC (10 mV)',
    dcBiasPlaceholder: 'Bias (OCV)',
    notesPlaceholder: 'Extra observations or hypotheses...',
    nyquistTitle: 'Nyquist Spectrum',
    nyquistTab: 'Nyquist',
    residualsTab: 'Residuals',
    rawDataTag: 'Measured',
    drtFitTag: 'Measured + DRT Fit',
    drtTitle: 'DRT Distribution',
    drtSub: 'γ(ln τ) & multi-Gaussian deconvolution',
    exportDrtCsv: 'DRT CSV',
    exportPeaksCsv: 'Peaks CSV',
    showSensitivity: 'Overlay λ/10 & 10λ',
    awaitingDataTitle: 'Awaiting EIS Impedance Data',
    awaitingDataDesc: "Upload or paste 3-column EIS data (Freq, Z', Z'') on the left, or click Load Sample EIS to explore.",
    awaitingDRT: 'Click Run DRT or let Copilot pick optimal parameters',
    deconvTitle: 'Peak Deconvolution Metrics',
    peakCol: 'Peak',
    heightCol: 'Height (Ω)',
    fwhmCol: 'FWHM (dec)',
    areaCol: 'Area / Rᵢ (Ω)',
    shareCol: 'Share',
    fitQualityR2: 'Fit Quality R²',
    relL2Err: 'Rel. L2 Error',
    totalRp: 'Total Area Rₚ',
    stabilityTitle: 'Regularization Stability Audit (λ/10 vs λ vs 10λ)',
    copilotTitle: 'DRT Copilot',
    copilotSubtitle: 'Full-Workflow Agent',
    quickFullWorkflow: 'Run Full Workflow',
    quickInspectAndSelect: 'Diagnose & Select λ',
    quickSensitivity: 'λ Stability Audit',
    quickAutoFit: 'Auto-Optimize Peaks',
    quickReport: 'Generate Report',
    copilotEmptyTitle: 'Electrochemical Copilot Ready',
    copilotEmptyDesc: 'I can inspect EIS data quality, select regularization & inductance options, run DRT & sensitivity checks, iterate peak fits, and publish an illustrated mechanism report in sync with the workbench.',
    copilotPlaceholder: 'Ask a question or give context, e.g. "NCM811 at 25°C, 50% SOC, run full analysis"...',
    copilotNoLlmBanner: 'No LLM endpoint configured yet. Add your API key and model to start Copilot.',
    openSettings: 'Configure LLM',
    sendBtn: 'Send',
    stopBtn: 'Stop',
    clearChatBtn: 'Clear',
    llmModalTitle: 'LLM Endpoint Settings',
    llmModalSub: 'Works with any OpenAI-compatible API. Keys stay in your browser and are never logged or saved on the server.',
    presetsLabel: 'Provider Presets',
    baseUrlLabel: 'API Base URL',
    apiKeyLabel: 'API Key',
    modelLabel: 'Model Name',
    temperatureLabel: 'Temperature',
    maxTokensLabel: 'Max Tokens (optional)',
    maxTokensPlaceholder: 'Leave empty for model default',
    enableThinkingLabel: 'Enable Thinking mode (extra_body)',
    useToolsLabel: 'Enable Function Calling workflow tools',
    storageModeLabel: 'Browser Storage',
    storageLocal: 'Persist (localStorage)',
    storageSession: 'Tab only (sessionStorage)',
    testConnection: 'Test Connection',
    testingConnection: 'Testing...',
    saveSettings: 'Save Settings',
    clearSettings: 'Clear Custom',
    cancelBtn: 'Cancel',
    reportEmptyTitle: 'No Analysis Report Yet',
    reportEmptyDesc: 'Run "Generate Report" or "Run Full Workflow" in Copilot. Figures from the workbench will be embedded automatically.',
    generateReportNow: 'Generate Report with Copilot',
    exportHtml: 'Export HTML',
    exportMd: 'Export Markdown',
    printPdf: 'Print / Save PDF',
    fig1Caption: 'Fig. 1. Experimental Nyquist spectrum compared with DRT reconstruction fit.',
    fig2Caption: 'Fig. 2. Distribution of relaxation times γ(ln τ) with Gaussian peak deconvolution.',
    attachedFigures: 'Attached Figures',
    peakTableCaption: 'Table 1. Quantitative multi-Gaussian peak fitting summary.',
    errUpload: 'Upload failed',
    errDrt: 'DRT run failed',
    errSens: 'Stability check failed',
    errAutoPeak: 'Auto peak detection failed',
    errPeakInput: 'Enter at least one valid peak center (log₁₀ τ).',
    errPeakFit: 'Peak fit failed',
    errNeedData: 'Please upload EIS data first.',
    stable: 'Stable',
    moderate: 'Moderate',
    unstable: 'Sensitive',
    noiseLow: 'Low',
    noiseModerate: 'Moderate',
    noiseHigh: 'High',
    yes: 'Detected',
    no: 'None',
  },
};
