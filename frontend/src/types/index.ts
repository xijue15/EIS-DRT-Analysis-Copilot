export type Language = 'zh' | 'en';
export type ViewMode = 'workbench' | 'report';
export type StorageMode = 'local' | 'session';

export type CvType = 'GCV' | 'mGCV' | 'rGCV' | 'LC' | 're-im' | 'kf' | 'custom';
export type RbfType = 'Gaussian' | 'C0 Matern' | 'C2 Matern' | 'C4 Matern' | 'C6 Matern' | 'Inverse Quadratic' | 'Inverse Quadric' | 'Cauchy' | 'PWL';
export type DerUsed = '1st order' | '2nd order';
export type DataUsed = 'Combined Re-Im Data' | 'Re Data' | 'Im Data';
export type ShapeControl = 'FWHM Coefficient' | 'Shape Factor';

export interface EISData {
  freq: number[];
  Z_prime: number[];
  Z_double_prime: number[];
  tau: number[];
  imag_sign: number;
  source_name?: string;
}

export interface SolverParams {
  imag_sign: number;
  cv_type: CvType;
  reg_param: number;
  induct_used: number;
  rbf_type: RbfType;
  der_used: DerUsed;
  data_used: DataUsed;
  shape_control: ShapeControl;
  coeff: number;
}

export interface InspectionResult {
  n_points: number;
  f_min: number;
  f_max: number;
  decades: number;
  pts_per_decade: number;
  r_hf: number;
  r_lf: number;
  delta_r: number;
  positive_imag_fraction: number;
  sign_warning: boolean;
  has_inductive_tail: boolean;
  inductive_points: number;
  noise_metric: number;
  noise_level: 'low' | 'moderate' | 'high';
  warnings: string[];
  rationales: string[];
  recommended_params: Partial<SolverParams>;
}

export interface AutoPeakCandidate {
  log10_tau: number;
  tau_s: number;
  freq_hz: number;
  gamma: number;
  prominence: number;
}

export interface DRTResult {
  tau: number[];
  gamma: number[];
  lambda_used: number;
  r_inf: number | null;
  inductance: number | null;
  freq_used: number[];
  z_exp_re: number[];
  z_exp_im: number[];
  z_fit_re: number[];
  z_fit_im: number[];
  res_re: number[];
  res_im: number[];
  rmse_re: number | null;
  rmse_im: number | null;
  rel_error: number | null;
  warnings: string[];
  params_used: Partial<SolverParams>;
  auto_peaks: AutoPeakCandidate[];
}

export interface SensitivityCurve {
  scale: string;
  reg_param: number;
  tau: number[];
  gamma: number[];
  peaks: AutoPeakCandidate[];
}

export interface PeakStabilityItem {
  index: number;
  log10_tau: number;
  tau_s: number;
  status: 'stable' | 'moderate' | 'unstable';
  max_shift_decades: number | null;
  present_in_low: boolean;
  present_in_high: boolean;
  low_log10_tau: number | null;
  high_log10_tau: number | null;
  note: string;
}

export interface SensitivityResult {
  base_lambda: number;
  curves: SensitivityCurve[];
  peak_stability: PeakStabilityItem[];
  summary: string;
}

export interface FittedPeakDetail {
  index: number;
  log10_tau: number;
  tau_s: number;
  freq_hz: number;
  height: number;
  sigma_log10: number;
  fwhm_decades: number;
  area: number;
  area_fraction: number;
  initial_log10_tau: number;
}

export interface PeakFitResult {
  fit_params: number[];
  areas: number[];
  peak_positions: number[];
  initial_positions: number[];
  peaks: FittedPeakDetail[];
  r2: number | null;
  rel_l2_error: number | null;
  total_rp: number;
  residual_hint?: string | null;
}

export interface ExperimentContext {
  cell_type: string;
  soc: string;
  temperature: string;
  state: string;
  cycle_stage: string;
  ac_amplitude: string;
  dc_bias: string;
  notes: string;
}

export interface ReportData {
  markdown: string;
  updated_at: string;
}

export interface SessionCharts {
  eis_chart: string | null;
  drt_chart: string | null;
  peaks_chart: string | null;
}

export interface SessionState {
  user_id: string;
  eis: EISData | null;
  inspection: InspectionResult | null;
  drt: DRTResult | null;
  sensitivity: SensitivityResult | null;
  peaks: PeakFitResult | null;
  analysis_context: ExperimentContext;
  report: ReportData | null;
  charts?: SessionCharts;
}

export interface LLMConfig {
  base_url: string;
  api_key: string;
  model: string;
  temperature: number;
  max_tokens: number | null;
  enable_thinking: boolean;
  use_tools: boolean;
  storage_mode: StorageMode;
}

export interface ServerLLMStatus {
  configured: boolean;
  model: string | null;
  pydrt_ready?: boolean;
  pydrt_error?: string | null;
}

export interface ToolStep {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  status: 'running' | 'ok' | 'error';
  summary?: string;
  metrics?: Record<string, unknown>;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  tools?: ToolStep[];
  notices?: string[];
  error?: string;
  timestamp: string;
  streaming?: boolean;
}
