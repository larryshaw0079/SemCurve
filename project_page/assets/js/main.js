// SemCurve Interactive Project Page Script
// Zero external dependencies; renders pipeline explorer, comparison gallery,
// sortable leaderboard, ablation panels, Pareto charts, and latency breakdowns.

const PIPELINE_STAGES = [
  {
    id: 'A',
    tab: 'Semantic Curve',
    title: 'Global MST Ordering & Within-Cluster Seriation',
    body: 'For each attention head, post-RoPE video queries and keys are partitioned via warm-started k-means (C_q = 512, C_k = 1024). A deterministic DFS preorder traversal of the centroid minimum spanning tree (MST) places similar clusters adjacently, and sorting tokens along d_c = μ_{c+} − μ_{c−} aligns both cluster boundaries so that pages straddling boundaries stay coherent.',
    formula: '‖x − μ_{c+}‖² − ‖x − μ_{c−}‖² = −2 xᵀ(μ_{c+} − μ_{c−}) + const',
    pills: ['C_q = 512, C_k = 1024', 'Prim MST O(C²D)', 'Refresh T_ref = 5 steps', '+3.84 dB vs. random order'],
    visualType: 'svg-curve',
    caption: 'MST preorder places semantically similar clusters adjacently; within-cluster seriation aligns interface tokens.'
  },
  {
    id: 'B',
    tab: 'Fixed-size Pages',
    title: 'Decoupled Fixed-Page Paged KV Execution',
    body: 'Because the 1D semantic curve is smooth across cluster boundaries, SemCurve slices reordered queries into uniform B_q = 128 blocks and reordered keys/values into uniform B_k = 64 pages—completely decoupling grouping from execution. Reordered K/V act as a paged KV cache for an unmodified FlashAttention-3 kernel with zero tile padding and no host-synchronizing plan().',
    formula: 'B_q = 128 query blocks  ×  B_k = 64 key/value pages  →  FA3 Paged-KV',
    pills: ['0% tile padding', 'No host sync', '1.01–1.02× dense kernel cost/density', 'Exact dense equivalence'],
    visualType: 'svg-pages',
    caption: 'Up to 55–87% of fixed pages cross cluster boundaries, yet stay coherent and run on unmodified FA3 paged attention.'
  },
  {
    id: 'C',
    tab: 'Variance Comp. & Routing',
    title: 'Gaussian Key-Variance Correction & Error-Aware Routing',
    body: 'Replacing a skipped page with its centroid underestimates softmax mass by Jensen’s inequality whenever keys vary. Modeling page keys as isotropic Gaussian N(k̄_j, σ_j² I) adds a closed-form +½ s²‖q_i‖² σ_j² logit correction. Error-aware routing with a 2m_0 budget floor guarantees top-m_0 high-mass pages while reserving slots for high-residual pages.',
    formula: 'ℓ̃_ij = s q_iᵀ k̄_j + ½ s² ‖q_i‖² σ_j² + log n_j',
    pills: ['Closed-form scalar σ_j²', 'Fused Triton kernel', '+1.59 dB vs. mean-only', '+1.80 dB vs. top-p'],
    visualType: 'img',
    imgSrc: 'assets/img/page_compensation.png',
    imgAlt: 'Variance-aware page compensation diagram showing mean key, key variance, and mean value.',
    caption: 'Second-order Gaussian key-variance correction removes Jensen underestimation on skipped pages.'
  },
  {
    id: 'D',
    tab: 'CFG-Coherent Routing',
    title: 'Pass-Averaged Curves & Union Page Selection',
    body: 'Under classifier-free guidance, y^CFG = y^unc + g(y^cond − y^unc) amplifies inter-pass error mismatch e^cond − e^unc. Independent routing decorrelates errors across passes. SemCurve instead builds one shared curve from pass-averaged queries/keys, runs per-pass routing, and executes the union page table S_b = S_b^cond ∪ S_b^unc while keeping per-pass statistics.',
    formula: 'e^CFG = e^unc + g (e^cond − e^unc),   S_b = S_b^cond ∪ S_b^unc',
    pills: ['Shared curve (saves 2.7 s/step)', 'Elementwise mask OR', '1.3–3.5× lower e_CFG', '+0.86–2.30 dB on Wan2.2'],
    visualType: 'img',
    imgSrc: 'assets/img/page_selection.png',
    imgAlt: 'Page selection combining attention mass and compensation error.',
    caption: 'Error-aware selection combined with CFG-coherent union masks aligns errors across conditional and unconditional passes.'
  }
];

const COMPARISONS = [
  {
    id: 'hy-baseball',
    group: 'hunyuan',
    tag: 'HunyuanVideo T2V',
    title: 'Catching or throwing a baseball',
    meta: 'PSNR 32.77 dB · 1.68× speedup · 23.4% density',
    prompt: '“A person is catching or throwing a baseball. Realistic, Natural lighting, Casual.”',
    img: 'assets/img/comparison1.png',
    highlight: '+5.24 dB over HVA'
  },
  {
    id: 'wan-main',
    group: 'wan_t2v',
    tag: 'Wan2.2 T2V',
    title: 'Main paper qualitative comparison',
    meta: 'CFG-coherent routing · 1.40× speedup',
    prompt: 'Dense reference vs. clustering-based sparse attention baselines and SemCurve.',
    img: 'assets/img/comparison2.png',
    highlight: 'Faithful fine detail'
  },
  {
    id: 'hy-1',
    group: 'hunyuan',
    tag: 'HunyuanVideo T2V',
    title: 'HunyuanVideo 720p comparison #1',
    meta: '129 frames · 720×1280 · matched seed',
    prompt: 'Qualitative frame-by-frame fidelity against Dense, SVG2, SVG-EAR, and HVA.',
    img: 'assets/img/comp_hunyuan_t2v_1.png',
    highlight: 'HunyuanVideo 129f'
  },
  {
    id: 'hy-2',
    group: 'hunyuan',
    tag: 'HunyuanVideo T2V',
    title: 'HunyuanVideo 720p comparison #2',
    meta: '129 frames · 720×1280 · matched seed',
    prompt: 'Qualitative frame-by-frame fidelity against Dense, SVG2, SVG-EAR, and HVA.',
    img: 'assets/img/comp_hunyuan_t2v_2.png',
    highlight: 'HunyuanVideo 129f'
  },
  {
    id: 'wan-t2v-1',
    group: 'wan_t2v',
    tag: 'Wan2.2 T2V',
    title: 'Wan2.2 T2V 720p comparison #1',
    meta: '81 frames · 720×1280 · CFG-coherent',
    prompt: 'Zero-shot transfer to Wan2.2-A14B text-to-video with CFG-coherent routing.',
    img: 'assets/img/comp_wan_t2v_1.png',
    highlight: 'Wan2.2 T2V 81f'
  },
  {
    id: 'wan-t2v-2',
    group: 'wan_t2v',
    tag: 'Wan2.2 T2V',
    title: 'Wan2.2 T2V 720p comparison #2',
    meta: '81 frames · 720×1280 · CFG-coherent',
    prompt: 'Zero-shot transfer to Wan2.2-A14B text-to-video with CFG-coherent routing.',
    img: 'assets/img/comp_wan_t2v_2.png',
    highlight: 'Wan2.2 T2V 81f'
  },
  {
    id: 'wan-i2v-1',
    group: 'wan_i2v',
    tag: 'Wan2.2 I2V',
    title: 'Wan2.2 I2V 720p comparison #1',
    meta: '81 frames · 720×1280 · +1.49 dB over HVA',
    prompt: 'Image-to-video generation preserving subject identity and motion trajectory.',
    img: 'assets/img/comp_wan_i2v_1.png',
    highlight: 'Wan2.2 I2V 81f'
  },
  {
    id: 'wan-i2v-2',
    group: 'wan_i2v',
    tag: 'Wan2.2 I2V',
    title: 'Wan2.2 I2V 720p comparison #2',
    meta: '81 frames · 720×1280 · +1.49 dB over HVA',
    prompt: 'Image-to-video generation preserving subject identity and motion trajectory.',
    img: 'assets/img/comp_wan_i2v_2.png',
    highlight: 'Wan2.2 I2V 81f'
  }
];

const BENCHMARK_DATA = {
  hunyuan: {
    label: 'HunyuanVideo T2V (13B, 129f, 720p, n = 118,800)',
    denseVBench: 82.82,
    rows: [
      { method: 'Dense', cat: 'dense', year: '—', psnr: null, ssim: null, lpips: null, vbench: 82.82, density: 100.0, speedup: 1.00 },
      { method: 'SpargeAttn', cat: 'position', year: '2025', psnr: 28.21, ssim: 0.889, lpips: 0.097, vbench: 82.88, density: 30.1, speedup: 2.15, dagger: true },
      { method: 'Jenga', cat: 'position', year: '2025', psnr: 28.13, ssim: 0.889, lpips: 0.098, vbench: 82.71, density: 19.7, speedup: 1.85, dagger: true },
      { method: 'SVG2', cat: 'cluster', year: '2025', psnr: 32.61, ssim: 0.936, lpips: 0.051, vbench: 82.63, density: 26.5, speedup: 1.68, dagger: true },
      { method: 'SVG-EAR', cat: 'cluster', year: '2026', psnr: 35.14, ssim: 0.953, lpips: 0.035, vbench: 82.89, density: 26.4, speedup: 1.63, dagger: true },
      { method: 'HVA', cat: 'cluster', year: '2026', psnr: 33.52, ssim: 0.943, lpips: 0.044, vbench: 82.71, density: 31.4, speedup: 1.67, dagger: true },
      { method: 'SemCurve (ours)', cat: 'ours', year: '—', psnr: 36.90, ssim: 0.963, lpips: 0.027, vbench: 82.79, density: 23.5, speedup: 1.69,
        deltas: { psnr: '+1.76', ssim: '+0.010', lpips: '-0.008', vbench: '-0.10', speedup: '+0.06×' } }
    ]
  },
  wan_t2v: {
    label: 'Wan2.2 T2V (A14B, 81f, 720p, n = 75,600)',
    denseVBench: 85.97,
    rows: [
      { method: 'Dense', cat: 'dense', year: '—', psnr: null, ssim: null, lpips: null, vbench: 85.97, density: 100.0, speedup: 1.00 },
      { method: 'SpargeAttn', cat: 'position', year: '2025', psnr: 20.96, ssim: 0.719, lpips: 0.191, vbench: 85.88, density: 30.2, speedup: 1.76, dagger: true },
      { method: 'Jenga', cat: 'position', year: '2025', psnr: 22.65, ssim: 0.780, lpips: 0.144, vbench: 85.97, density: 41.5, speedup: 1.28, dagger: true },
      { method: 'SVG2', cat: 'cluster', year: '2025', psnr: 22.80, ssim: 0.783, lpips: 0.141, vbench: 85.80, density: 33.6, speedup: 1.34, dagger: true },
      { method: 'SVG-EAR', cat: 'cluster', year: '2026', psnr: 24.91, ssim: 0.848, lpips: 0.099, vbench: 85.84, density: 33.0, speedup: 1.32, dagger: true },
      { method: 'HVA', cat: 'cluster', year: '2026', psnr: 24.71, ssim: 0.841, lpips: 0.104, vbench: 86.00, density: 41.9, speedup: 1.37, dagger: true },
      { method: 'SemCurve (ours)', cat: 'ours', year: '—', psnr: 25.39, ssim: 0.851, lpips: 0.104, vbench: 86.02, density: 26.0, speedup: 1.40,
        deltas: { psnr: '+0.48', ssim: '+0.003', lpips: '+0.005', vbench: '+0.18', speedup: '+0.08×' } }
    ]
  },
  wan_i2v: {
    label: 'Wan2.2 I2V (A14B, 81f, 720p, n = 75,600)',
    denseVBench: 85.58,
    rows: [
      { method: 'Dense', cat: 'dense', year: '—', psnr: null, ssim: null, lpips: null, vbench: 85.58, density: 100.0, speedup: 1.00 },
      { method: 'SpargeAttn', cat: 'position', year: '2025', psnr: 25.42, ssim: 0.836, lpips: 0.098, vbench: 85.85, density: 30.2, speedup: 1.76, dagger: true },
      { method: 'Jenga', cat: 'position', year: '2025', psnr: 26.37, ssim: 0.851, lpips: 0.087, vbench: 85.53, density: 38.1, speedup: 1.32, dagger: true },
      { method: 'SVG2', cat: 'cluster', year: '2025', psnr: 23.72, ssim: 0.773, lpips: 0.141, vbench: 85.20, density: 29.9, speedup: 1.39, dagger: true },
      { method: 'SVG-EAR', cat: 'cluster', year: '2026', psnr: 25.68, ssim: 0.832, lpips: 0.102, vbench: 85.27, density: 29.4, speedup: 1.36, dagger: true },
      { method: 'HVA', cat: 'cluster', year: '2026', psnr: 27.16, ssim: 0.867, lpips: 0.079, vbench: 85.80, density: 37.0, speedup: 1.42, dagger: true },
      { method: 'SemCurve (ours)', cat: 'ours', year: '—', psnr: 28.65, ssim: 0.896, lpips: 0.064, vbench: 85.83, density: 24.8, speedup: 1.42,
        deltas: { psnr: '+1.49', ssim: '+0.029', lpips: '-0.015', vbench: '+0.03', speedup: '0.00×' } }
    ]
  }
};

const ABLATION_PANELS = [
  {
    claim: 'Keeping clusters contiguous in random order leaves up to 55% of blocks crossing unrelated clusters (27.72 dB). Ordering clusters via <b>MST preorder adds +3.25 dB</b> (44/48 prompts), and <b>within-cluster seriation adds +0.59 dB</b> to reach 31.56 dB—a total +3.84 dB gain over random cluster order and +7.14 dB over raster order.',
    title: 'Token ordering ablation (HunyuanVideo, 48 dev prompts)',
    metric: 'PSNR (dB)',
    min: 22, max: 33,
    rows: [
      { name: 'Raster order', psnr: 24.42, lpips: 0.250, dens: '29.0%', spd: '1.87×', delta: '−7.14 ± 0.42' },
      { name: 'Random cluster order', psnr: 27.72, lpips: 0.214, dens: '24.2%', spd: '1.89×', delta: '−3.84 ± 0.39' },
      { name: 'MST, no seriation', psnr: 30.97, lpips: 0.152, dens: '23.6%', spd: '1.88×', delta: '−0.59 ± 0.27' },
      { name: 'MST + seriation (SemCurve)', psnr: 31.56, lpips: 0.143, dens: '23.5%', spd: '1.85×', delta: 'ref.', ours: true }
    ]
  },
  {
    claim: 'Under top-p selection, compensation adds <b>+3.24 dB</b> at matched density. Replacing SVG-EAR’s variable clusters with fixed pages and mean-only compensation already reaches 29.97 dB at higher speed (1.85× vs 1.76×), and adding our <b>Gaussian key-variance correction adds +1.59 dB</b> at the same speedup.',
    title: 'Compensation & SVG-EAR bridge (HunyuanVideo, 48 dev prompts)',
    metric: 'PSNR (dB)',
    min: 24, max: 33,
    rows: [
      { name: 'Top-p, no compensation', psnr: 25.43, lpips: 0.232, dens: '19.4%', spd: '2.11×', delta: '−3.24 ± 0.37' },
      { name: 'Top-p + compensation', psnr: 28.67, lpips: 0.185, dens: '19.0%', spd: '2.03×', delta: 'ref.' },
      { name: 'SVG-EAR (variable clusters)', psnr: 29.66, lpips: 0.160, dens: '26.2%†', spd: '1.76×', delta: '−1.89 ± 0.40' },
      { name: 'SemCurve, mean only', psnr: 29.97, lpips: 0.156, dens: '23.6%', spd: '1.85×', delta: '−1.59 ± 0.42' },
      { name: 'SemCurve, mean + variance', psnr: 31.56, lpips: 0.143, dens: '23.5%', spd: '1.85×', delta: 'ref.', ours: true }
    ]
  },
  {
    claim: 'At ~19% density, error-aware routing with an m_0 floor matches top-p selection, whereas reserving at least m_0 error-based slots via our <b>2m_0 budget floor gains +1.80 dB over top-p</b> and +1.89 dB over the m_0 floor (40/48 prompts each) at comparable speed.',
    title: 'Routing budget policy at ~19% density (HunyuanVideo, 48 dev prompts)',
    metric: 'PSNR (dB)',
    min: 26, max: 32,
    rows: [
      { name: 'Top-p + compensation', psnr: 28.67, lpips: 0.185, dens: '19.0%', spd: '2.03×', delta: 'ref.' },
      { name: 'EAR, floor m_0', psnr: 28.58, lpips: 0.185, dens: '19.0%', spd: '1.98×', delta: '−0.09 ± 0.16' },
      { name: 'EAR, floor 2m_0 (ours)', psnr: 30.47, lpips: 0.156, dens: '18.6%', spd: '1.97×', delta: '+1.80 ± 0.37', ours: true }
    ]
  },
  {
    claim: 'Independent routing decorrelates conditional and unconditional errors, which CFG amplifies. <b>CFG-coherent routing</b> cuts guided attention error e_CFG from 0.083 → 0.053 (T2V) and 0.145 → 0.065 (I2V), gaining <b>+0.86 dB on T2V and +2.30 dB on I2V</b> while running faster by sharing curve construction.',
    title: 'CFG routing ablation on Wan2.2 (50 test prompts per task)',
    metric: 'PSNR (dB)',
    min: 23, max: 30,
    extraCol: 'e_CFG ↓',
    rows: [
      { name: 'T2V · Independent', psnr: 24.53, lpips: 0.119, dens: '24.7%', spd: '1.38×', delta: '0.083' },
      { name: 'T2V · Independent (τ=0.8)', psnr: 24.86, lpips: 0.112, dens: '28.3%', spd: '1.34×', delta: '0.079' },
      { name: 'T2V · CFG-coherent (ours)', psnr: 25.39, lpips: 0.104, dens: '26.0%', spd: '1.40×', delta: '0.053', ours: true },
      { name: 'I2V · Independent', psnr: 26.36, lpips: 0.096, dens: '23.7%', spd: '1.39×', delta: '0.145' },
      { name: 'I2V · Independent (τ=0.8)', psnr: 26.37, lpips: 0.094, dens: '26.6%', spd: '1.35×', delta: '0.139' },
      { name: 'I2V · CFG-coherent (ours)', psnr: 28.65, lpips: 0.064, dens: '24.8%', spd: '1.42×', delta: '0.065', ours: true }
    ]
  }
];

const PARETO_DATA = {
  hunyuan: {
    xmin: 1.58, xmax: 1.90, ymin: 27, ymax: 38.5,
    sweep: [
      { x: 1.64, y: 37.37, label: 'τ=0.8' },
      { x: 1.69, y: 36.90, label: 'τ=0.7' },
      { x: 1.79, y: 36.08, label: 'τ=0.6' },
      { x: 1.84, y: 35.34, label: 'τ=0.5' }
    ],
    baselines: [
      { name: 'SVG-EAR', x: 1.63, y: 35.14, color: '#d96426' },
      { name: 'HVA', x: 1.67, y: 33.52, color: '#0ea5e9' },
      { name: 'SVG2', x: 1.68, y: 32.61, color: '#94a3b8' },
      { name: 'Jenga', x: 1.85, y: 28.13, color: '#64748b' }
    ]
  },
  wan_t2v: {
    xmin: 1.25, xmax: 1.46, ymin: 21.5, ymax: 26.2,
    sweep: [
      { x: 1.34, y: 24.86, label: 'τ=0.8 (ind)' },
      { x: 1.38, y: 24.53, label: 'τ=0.7 (ind)' },
      { x: 1.43, y: 23.79, label: 'τ=0.6 (ind)' }
    ],
    cfgPoint: { x: 1.40, y: 25.39, label: 'CFG-coherent (τ=0.7)' },
    baselines: [
      { name: 'SVG-EAR', x: 1.32, y: 24.91, color: '#d96426' },
      { name: 'HVA', x: 1.37, y: 24.71, color: '#0ea5e9' },
      { name: 'SVG2', x: 1.34, y: 22.80, color: '#94a3b8' },
      { name: 'Jenga', x: 1.28, y: 22.65, color: '#64748b' }
    ]
  },
  wan_i2v: {
    xmin: 1.25, xmax: 1.46, ymin: 23.0, ymax: 29.4,
    sweep: [
      { x: 1.35, y: 26.37, label: 'τ=0.8 (ind)' },
      { x: 1.39, y: 26.36, label: 'τ=0.7 (ind)' },
      { x: 1.44, y: 25.62, label: 'τ=0.6 (ind)' }
    ],
    cfgPoint: { x: 1.42, y: 28.65, label: 'CFG-coherent (τ=0.7)' },
    baselines: [
      { name: 'SVG-EAR', x: 1.36, y: 25.68, color: '#d96426' },
      { name: 'HVA', x: 1.42, y: 27.16, color: '#0ea5e9' },
      { name: 'SVG2', x: 1.39, y: 23.72, color: '#94a3b8' },
      { name: 'Jenga', x: 1.32, y: 26.37, color: '#64748b' }
    ]
  }
};

const LATENCY_DATA = {
  wan_t2v: {
    maxVal: 5200,
    bars: [
      { name: 'Dense', segs: [0, 0, 3323, 1268, 307], tag: '4,898 s' },
      { name: 'SVG2', segs: [205, 24, 1858, 1267, 315], tag: '1.33×' },
      { name: 'SVG-EAR', segs: [205, 121, 1839, 1267, 314], tag: '1.31×' },
      { name: 'HVA', segs: [34, 30, 1997, 1277, 315], tag: '1.34×' },
      { name: 'SemCurve', segs: [245, 191, 1440, 1294, 323], tag: '1.40×', ours: true }
    ]
  },
  hunyuan: {
    maxVal: 4800,
    bars: [
      { name: 'Dense', segs: [0, 0, 3673, 572, 208], tag: '4,453 s' },
      { name: 'SVG2', segs: [126, 25, 1695, 567, 211], tag: '1.70×' },
      { name: 'SVG-EAR', segs: [126, 97, 1694, 567, 210], tag: '1.65×' },
      { name: 'HVA', segs: [42, 28, 1776, 572, 231], tag: '1.68×' },
      { name: 'SemCurve', segs: [217, 160, 1461, 568, 209], tag: '1.70×', ours: true }
    ]
  }
};

const LATENCY_LABELS = [
  { key: 'Clustering + perm', color: '#7c3aed' },
  { key: 'Routing + comp', color: '#ec4899' },
  { key: 'Attention', color: '#2563eb' },
  { key: 'Linear', color: '#94a3b8' },
  { key: 'Others', color: '#cbd5e1' }
];

// ============================================================ INIT
document.addEventListener('DOMContentLoaded', () => {
  initPipeline();
  initComparisons();
  initLeaderboard();
  initAblations();
  initParetoChart();
  initLatencyChart();
  initCopyButtons();
  initModal();
  initScrollSpy();
});

// ============================================================ 1. PIPELINE LADDER
function initPipeline() {
  const tabsEl = document.getElementById('ladder-tabs');
  const textEl = document.getElementById('ladder-text');
  const visEl = document.getElementById('ladder-visual');
  if (!tabsEl) return;

  PIPELINE_STAGES.forEach((st, idx) => {
    const btn = document.createElement('button');
    btn.className = 'tab-btn';
    btn.type = 'button';
    btn.role = 'tab';
    btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
    btn.innerHTML = `<span class="tab-badge">${st.id}</span><span>${st.tab}</span>`;
    btn.addEventListener('click', () => selectStage(idx));
    tabsEl.appendChild(btn);
  });

  function selectStage(idx) {
    const st = PIPELINE_STAGES[idx];
    tabsEl.querySelectorAll('.tab-btn').forEach((b, i) => b.setAttribute('aria-selected', i === idx ? 'true' : 'false'));
    textEl.innerHTML = `
      <h3>${st.title}</h3>
      <p>${st.body}</p>
      <div class="formula-box">${st.formula}</div>
      <div class="kv-pills">${st.pills.map(p => `<span class="kv-pill">${p}</span>`).join('')}</div>
    `;
    if (st.visualType === 'img') {
      visEl.innerHTML = `
        <img src="${st.imgSrc}" alt="${st.imgAlt}" data-zoom="${st.imgSrc}" data-cap="${st.caption}">
        <span class="vis-cap">${st.caption}</span>
      `;
    } else if (st.visualType === 'svg-curve') {
      visEl.innerHTML = `
        <svg viewBox="0 0 460 220" aria-label="Semantic Curve MST traversal and seriation">
          <defs>
            <marker id="arr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 8 5 L 0 9 z" fill="#6c3fb8"/>
            </marker>
          </defs>
          <text x="16" y="22" font-size="11.5" font-weight="600" fill="#3d424d">1. Centroid MST (DFS Preorder)</text>
          <line x1="65" y1="78" x2="145" y2="78" stroke="#cbd5e1" stroke-width="2.5"/>
          <line x1="145" y1="78" x2="215" y2="52" stroke="#cbd5e1" stroke-width="2.5"/>
          <line x1="215" y1="52" x2="295" y2="52" stroke="#cbd5e1" stroke-width="2.5"/>
          <line x1="145" y1="78" x2="235" y2="108" stroke="#cbd5e1" stroke-width="2.5"/>
          <path d="M 79 78 L 130 78" stroke="#6c3fb8" stroke-width="2.2" marker-end="url(#arr)"/>
          <path d="M 158 72 L 200 57" stroke="#6c3fb8" stroke-width="2.2" marker-end="url(#arr)"/>
          <path d="M 229 52 L 279 52" stroke="#6c3fb8" stroke-width="2.2" marker-end="url(#arr)"/>
          <path d="M 295 66 Q 278 104 251 108" fill="none" stroke="#6c3fb8" stroke-width="2" stroke-dasharray="4 3" marker-end="url(#arr)"/>
          <g font-family="IBM Plex Mono, monospace" font-size="12" font-weight="600" text-anchor="middle">
            <circle cx="65" cy="78" r="16" fill="#fee2e2" stroke="#ef4444" stroke-width="1.5"/><text x="65" y="82" fill="#991b1b">c1</text>
            <circle cx="145" cy="78" r="16" fill="#ede9fe" stroke="#7c3aed" stroke-width="1.5"/><text x="145" y="82" fill="#5b21b6">c2</text>
            <circle cx="215" cy="52" r="16" fill="#dcfce7" stroke="#16a34a" stroke-width="1.5"/><text x="215" y="56" fill="#166534">c3</text>
            <circle cx="295" cy="52" r="16" fill="#dbeafe" stroke="#2563eb" stroke-width="1.5"/><text x="295" y="56" fill="#1e40af">c4</text>
            <circle cx="235" cy="108" r="16" fill="#fef3c7" stroke="#d97706" stroke-width="1.5"/><text x="235" y="112" fill="#92400e">c5</text>
          </g>
          <text x="16" y="148" font-size="11.5" font-weight="600" fill="#3d424d">2. 1D Semantic Curve + Within-Cluster Seriation (xᵀ d_c)</text>
          <rect x="20" y="162" width="76" height="32" rx="5" fill="#fee2e2" stroke="#ef4444"/>
          <rect x="98" y="162" width="96" height="32" rx="5" fill="#ede9fe" stroke="#7c3aed"/>
          <rect x="196" y="162" width="78" height="32" rx="5" fill="#dcfce7" stroke="#16a34a"/>
          <rect x="276" y="162" width="84" height="32" rx="5" fill="#dbeafe" stroke="#2563eb"/>
          <rect x="362" y="162" width="78" height="32" rx="5" fill="#fef3c7" stroke="#d97706"/>
          <g font-family="IBM Plex Mono, monospace" font-size="11" fill="#111318" text-anchor="middle">
            <text x="58" y="182">c1 →</text><text x="146" y="182">← c2 →</text><text x="235" y="182">← c3 →</text><text x="318" y="182">← c4 →</text><text x="401" y="182">← c5</text>
          </g>
        </svg>
        <span class="vis-cap">${st.caption}</span>
      `;
    } else {
      visEl.innerHTML = `
        <svg viewBox="0 0 460 220" aria-label="Fixed-size pages crossing cluster boundaries">
          <text x="16" y="24" font-size="11.5" font-weight="600" fill="#3d424d">Variable-size clusters along 1D semantic curve</text>
          <rect x="20" y="36" width="88" height="28" rx="4" fill="#fee2e2" stroke="#ef4444"/>
          <rect x="110" y="36" width="128" height="28" rx="4" fill="#ede9fe" stroke="#7c3aed"/>
          <rect x="240" y="36" width="66" height="28" rx="4" fill="#dcfce7" stroke="#16a34a"/>
          <rect x="308" y="36" width="132" height="28" rx="4" fill="#dbeafe" stroke="#2563eb"/>
          <g font-family="IBM Plex Mono, monospace" font-size="11" fill="#3d424d" text-anchor="middle">
            <text x="64" y="54">Cluster 1</text><text x="174" y="54">Cluster 2</text><text x="273" y="54">C3</text><text x="374" y="54">Cluster 4</text>
          </g>
          <text x="16" y="96" font-size="11.5" font-weight="600" fill="#3d424d">Uniform 64-token KV pages (zero padding, FA3 paged-KV)</text>
          ${[0, 1, 2, 3, 4, 5].map(i => {
            const x = 20 + i * 71;
            const cross = i === 1 || i === 3 || i === 4;
            return `
              <rect x="${x}" y="108" width="66" height="44" rx="5" fill="${cross ? '#f3eefc' : '#ffffff'}" stroke="${cross ? '#6c3fb8' : '#94a3b8'}" stroke-width="${cross ? 1.8 : 1.2}"/>
              <text x="${x + 33}" y="128" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="600" fill="#111318">Page ${i + 1}</text>
              <text x="${x + 33}" y="143" text-anchor="middle" font-size="9.5" fill="${cross ? '#6c3fb8' : '#686e7b'}">${cross ? 'straddles' : '64 toks'}</text>
            `;
          }).join('')}
          <rect x="20" y="172" width="420" height="32" rx="6" fill="#edf8f1" stroke="#86efac"/>
          <text x="230" y="192" text-anchor="middle" font-size="12" font-weight="600" fill="#147a38">Unmodified FlashAttention-3 Paged-KV · 1.01–1.02× dense cost/density</text>
        </svg>
        <span class="vis-cap">${st.caption}</span>
      `;
    }
  }

  selectStage(0);
}

// ============================================================ 2. COMPARISONS GALLERY
function initComparisons() {
  const filterEl = document.getElementById('case-filter');
  const listEl = document.getElementById('case-list');
  const stageEl = document.getElementById('case-stage');
  if (!filterEl) return;

  const filters = [
    { key: 'all', label: 'All (8)' },
    { key: 'hunyuan', label: 'HunyuanVideo T2V' },
    { key: 'wan_t2v', label: 'Wan2.2 T2V' },
    { key: 'wan_i2v', label: 'Wan2.2 I2V' }
  ];

  let activeFilter = 'all';
  let activeId = COMPARISONS[0].id;

  function renderFilters() {
    filterEl.innerHTML = '';
    filters.forEach(f => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (activeFilter === f.key ? ' active' : '');
      btn.textContent = f.label;
      btn.addEventListener('click', () => {
        activeFilter = f.key;
        const visible = COMPARISONS.filter(c => activeFilter === 'all' || c.group === activeFilter);
        if (!visible.some(c => c.id === activeId)) activeId = visible[0].id;
        renderFilters();
        renderList();
        renderStage();
      });
      filterEl.appendChild(btn);
    });
  }

  function renderList() {
    const visible = COMPARISONS.filter(c => activeFilter === 'all' || c.group === activeFilter);
    listEl.innerHTML = '';
    visible.forEach(c => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'case-item' + (c.id === activeId ? ' active' : '');
      btn.innerHTML = `
        <span class="case-item-tag">${c.tag}</span>
        <span class="case-item-title">${c.title}</span>
        <span class="case-item-meta">${c.meta}</span>
      `;
      btn.addEventListener('click', () => {
        activeId = c.id;
        renderList();
        renderStage();
      });
      listEl.appendChild(btn);
    });
  }

  function renderStage() {
    const c = COMPARISONS.find(x => x.id === activeId) || COMPARISONS[0];
    stageEl.innerHTML = `
      <div class="case-head">
        <div>
          <h3>${c.title}</h3>
          <p class="note" style="margin-top:4px">${c.prompt}</p>
        </div>
        <div class="case-badges">
          <span class="badge badge-accent">${c.tag}</span>
          <span class="badge badge-green">${c.highlight}</span>
        </div>
      </div>
      <a class="fig-link" data-zoom="${c.img}" data-cap="${c.tag} — ${c.title}: ${c.prompt}">
        <img src="${c.img}" alt="${c.title}" loading="lazy">
      </a>
    `;
  }

  renderFilters();
  renderList();
  renderStage();
}

// ============================================================ 3. SORTABLE LEADERBOARD
function initLeaderboard() {
  const tabsEl = document.getElementById('lb-tabs');
  const tableEl = document.getElementById('lb');
  if (!tabsEl || !tableEl) return;

  const tasks = [
    { key: 'hunyuan', label: 'HunyuanVideo T2V' },
    { key: 'wan_t2v', label: 'Wan2.2 T2V' },
    { key: 'wan_i2v', label: 'Wan2.2 I2V' }
  ];

  let activeTask = 'hunyuan';
  let sortKey = null;
  let sortDir = -1;

  const cols = [
    { key: 'method', label: 'Method', sortable: false },
    { key: 'year', label: 'Year', sortable: true },
    { key: 'psnr', label: 'PSNR ↑', sortable: true, higher: true },
    { key: 'ssim', label: 'SSIM ↑', sortable: true, higher: true },
    { key: 'lpips', label: 'LPIPS ↓', sortable: true, higher: false },
    { key: 'vbench', label: 'VBench ↑', sortable: true, higher: true },
    { key: 'density', label: 'Density ↓', sortable: true, higher: false },
    { key: 'speedup', label: 'Speedup ↑', sortable: true, higher: true }
  ];

  function renderTabs() {
    tabsEl.innerHTML = '';
    tasks.forEach(t => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (activeTask === t.key ? ' active' : '');
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        activeTask = t.key;
        sortKey = null;
        renderTabs();
        renderTable();
      });
      tabsEl.appendChild(btn);
    });
  }

  function formatDelta(val, lowerIsBetter) {
    if (!val) return '';
    if (val.startsWith('0.00')) return `<span class="delta-tie">${val}</span>`;
    const isGood = lowerIsBetter ? val.startsWith('-') : val.startsWith('+');
    return `<span class="${isGood ? 'delta-up' : 'delta-down'}">${val}</span>`;
  }

  function renderTable() {
    const dataset = BENCHMARK_DATA[activeTask];
    let rows = [...dataset.rows];
    const denseRow = rows.find(r => r.cat === 'dense');
    let sparseRows = rows.filter(r => r.cat !== 'dense');

    if (sortKey) {
      sparseRows.sort((a, b) => {
        const va = parseFloat(a[sortKey]) || 0;
        const vb = parseFloat(b[sortKey]) || 0;
        return (va - vb) * sortDir;
      });
    }

    const bestPsnr = Math.max(...sparseRows.map(r => r.psnr));
    const bestSsim = Math.max(...sparseRows.map(r => r.ssim));
    const bestLpips = Math.min(...sparseRows.map(r => r.lpips));
    const bestVbench = Math.max(...sparseRows.map(r => r.vbench));
    const bestSpeed = Math.max(...sparseRows.map(r => r.speedup));

    const thead = `<thead><tr>${cols.map(c => {
      const cls = [c.sortable ? 'sortable' : '', sortKey === c.key ? 'sort-active' : ''].filter(Boolean).join(' ');
      const arrow = sortKey === c.key ? (sortDir === -1 ? ' ↓' : ' ↑') : '';
      return `<th class="${cls}" data-col="${c.key}">${c.label}${arrow}</th>`;
    }).join('')}</tr></thead>`;

    const allDisplay = [denseRow, ...sparseRows];
    const tbody = `<tbody>
      <tr class="row-group"><td colspan="8">${dataset.label}</td></tr>
      ${allDisplay.map(r => {
        const dotColor = r.cat === 'ours' ? '#6c3fb8' : r.cat === 'cluster' ? '#2563eb' : r.cat === 'position' ? '#94a3b8' : '#111318';
        const typeLabel = r.cat === 'position' ? 'Position' : r.cat === 'cluster' ? 'Cluster' : r.cat === 'dense' ? 'Reference' : 'Cluster · Ours';
        const d = r.deltas || {};
        return `<tr class="${r.cat === 'ours' ? 'row-ours' : ''}">
          <td><span class="m-dot" style="background:${dotColor}"></span>${r.method}<span class="m-type">${typeLabel}</span></td>
          <td>${r.year}</td>
          <td class="${r.psnr === bestPsnr ? 'best' : ''}">${r.psnr !== null ? r.psnr.toFixed(2) : '—'}${formatDelta(d.psnr, false)}</td>
          <td class="${r.ssim === bestSsim ? 'best' : ''}">${r.ssim !== null ? r.ssim.toFixed(3) : '—'}${formatDelta(d.ssim, false)}</td>
          <td class="${r.lpips === bestLpips ? 'best' : ''}">${r.lpips !== null ? r.lpips.toFixed(3) : '—'}${formatDelta(d.lpips, true)}</td>
          <td class="${r.vbench === bestVbench ? 'best' : ''}">${r.vbench.toFixed(2)}${formatDelta(d.vbench, false)}</td>
          <td>${r.density.toFixed(1)}%${r.dagger ? '†' : ''}</td>
          <td class="${r.speedup === bestSpeed ? 'best' : ''}">${r.speedup.toFixed(2)}×${formatDelta(d.speedup, false)}</td>
        </tr>`;
      }).join('')}
    </tbody>`;

    tableEl.innerHTML = thead + tbody;
    tableEl.querySelectorAll('th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const key = th.dataset.col;
        const colDef = cols.find(c => c.key === key);
        if (sortKey === key) {
          sortDir *= -1;
        } else {
          sortKey = key;
          sortDir = colDef.higher ? -1 : 1;
        }
        renderTable();
      });
    });
  }

  renderTabs();
  renderTable();
}

// ============================================================ 4. ABLATION PANELS
function initAblations() {
  const tabsEl = document.getElementById('mt-tabs');
  const bodyEl = document.getElementById('mt-body');
  if (!tabsEl || !bodyEl) return;

  function renderPanel(idx) {
    const p = ABLATION_PANELS[idx];
    tabsEl.querySelectorAll('.mt-tab').forEach((b, i) => b.setAttribute('aria-selected', i === idx ? 'true' : 'false'));

    const svgH = 38 * p.rows.length + 34;
    const barsSvg = `
      <svg viewBox="0 0 460 ${svgH}" aria-label="${p.title}">
        ${p.rows.map((r, i) => {
          const y = 18 + i * 38;
          const pct = Math.max(0.06, (r.psnr - p.min) / (p.max - p.min));
          const w = Math.round(pct * 220);
          const fill = r.ours ? '#6c3fb8' : '#94a3b8';
          return `
            <text x="4" y="${y + 15}" font-size="11.5" font-weight="${r.ours ? '700' : '500'}" fill="${r.ours ? '#111318' : '#3d424d'}">${r.name}</text>
            <rect x="180" y="${y + 3}" width="220" height="18" rx="4" fill="#f1f3f5"/>
            <rect x="180" y="${y + 3}" width="${w}" height="18" rx="4" fill="${fill}"/>
            <text x="${186 + w}" y="${y + 16}" font-family="IBM Plex Mono, monospace" font-size="11.5" font-weight="600" fill="${r.ours ? '#6c3fb8' : '#111318'}">${r.psnr.toFixed(2)}</text>
          `;
        }).join('')}
      </svg>
    `;

    const lastCol = p.extraCol || 'ΔPSNR';
    const tableHtml = `
      <div class="table-wrap">
        <table class="lb">
          <thead>
            <tr>
              <th>Variant</th>
              <th>PSNR ↑</th>
              <th>LPIPS ↓</th>
              <th>Dens.</th>
              <th>Spd.</th>
              <th>${lastCol}</th>
            </tr>
          </thead>
          <tbody>
            ${p.rows.map(r => `
              <tr class="${r.ours ? 'row-ours' : ''}">
                <td>${r.name}</td>
                <td class="${r.ours ? 'best' : ''}">${r.psnr.toFixed(2)}</td>
                <td>${r.lpips.toFixed(3)}</td>
                <td>${r.dens}</td>
                <td>${r.spd}</td>
                <td>${r.delta}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    bodyEl.innerHTML = `
      <p class="mt-claim">${p.claim}</p>
      <div class="ablation-grid">
        <figure class="chart-card">
          <figcaption><b>${p.title}</b><span>Bar length shows ${p.metric}; higher is more faithful to dense attention.</span></figcaption>
          <div class="chart" style="margin-top:12px">${barsSvg}</div>
        </figure>
        ${tableHtml}
      </div>
    `;
  }

  tabsEl.querySelectorAll('.mt-tab').forEach((btn, idx) => {
    btn.addEventListener('click', () => renderPanel(idx));
  });
  renderPanel(0);
}

// ============================================================ 5. PARETO CHART
function initParetoChart() {
  const container = document.getElementById('chart-pareto');
  const tabs = document.getElementById('pareto-tabs');
  if (!container || !tabs) return;

  let active = 'hunyuan';

  function draw() {
    const d = PARETO_DATA[active];
    const W = 500, H = 300;
    const pad = { l: 48, r: 22, t: 20, b: 40 };
    const pw = W - pad.l - pad.r;
    const ph = H - pad.t - pad.b;

    const sx = x => pad.l + ((x - d.xmin) / (d.xmax - d.xmin)) * pw;
    const sy = y => pad.t + (1 - (y - d.ymin) / (d.ymax - d.ymin)) * ph;

    // Grid ticks
    const xTicks = 4, yTicks = 4;
    let grid = '';
    for (let i = 0; i <= xTicks; i++) {
      const val = d.xmin + (i / xTicks) * (d.xmax - d.xmin);
      const x = sx(val);
      grid += `<line x1="${x}" y1="${pad.t}" x2="${x}" y2="${H - pad.b}" stroke="#e4e5e8" stroke-dasharray="3 3"/>`;
      grid += `<text x="${x}" y="${H - pad.b + 16}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10.5" fill="#686e7b">${val.toFixed(2)}×</text>`;
    }
    for (let i = 0; i <= yTicks; i++) {
      const val = d.ymin + (i / yTicks) * (d.ymax - d.ymin);
      const y = sy(val);
      grid += `<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="#e4e5e8" stroke-dasharray="3 3"/>`;
      grid += `<text x="${pad.l - 8}" y="${y + 4}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="10.5" fill="#686e7b">${val.toFixed(0)}</text>`;
    }

    // Dominated region polygon
    const frontier = d.cfgPoint ? [d.cfgPoint, d.sweep[d.sweep.length - 1]] : d.sweep;
    let polyPts = `${sx(d.xmin)},${sy(d.ymin)} ${sx(d.xmin)},${sy(frontier[0].y)} `;
    frontier.forEach((pt, idx) => {
      polyPts += `${sx(pt.x)},${sy(pt.y)} `;
      if (idx < frontier.length - 1) polyPts += `${sx(pt.x)},${sy(frontier[idx + 1].y)} `;
    });
    polyPts += `${sx(frontier[frontier.length - 1].x)},${sy(d.ymin)}`;

    const linePath = d.sweep.map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.x)} ${sy(p.y)}`).join(' ');

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" aria-label="Quality-speed trade-off chart">
        ${grid}
        <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${H - pad.b}" stroke="#cfd2d8" stroke-width="1.2"/>
        <line x1="${pad.l}" y1="${H - pad.b}" x2="${W - pad.r}" y2="${H - pad.b}" stroke="#cfd2d8" stroke-width="1.2"/>
        <polygon points="${polyPts}" fill="rgba(108, 63, 184, 0.08)"/>
        <path d="${linePath}" fill="none" stroke="#6c3fb8" stroke-width="2.4"/>
        ${d.baselines.map(b => `
          <g class="pt" data-tip="${b.name}: ${b.y.toFixed(2)} dB @ ${b.x.toFixed(2)}×">
            <rect x="${sx(b.x) - 5}" y="${sy(b.y) - 5}" width="10" height="10" rx="2" fill="${b.color}" stroke="#ffffff" stroke-width="1.5"/>
            <text x="${sx(b.x) + 8}" y="${sy(b.y) + 4}" font-size="10.5" font-weight="500" fill="#3d424d">${b.name}</text>
          </g>
        `).join('')}
        ${d.sweep.map(p => `
          <g class="pt" data-tip="SemCurve (${p.label}): ${p.y.toFixed(2)} dB @ ${p.x.toFixed(2)}×">
            <circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="5" fill="#6c3fb8" stroke="#ffffff" stroke-width="1.6"/>
            <text x="${sx(p.x) + 7}" y="${sy(p.y) - 6}" font-family="IBM Plex Mono, monospace" font-size="10" fill="#6c3fb8">${p.label}</text>
          </g>
        `).join('')}
        ${d.cfgPoint ? `
          <g class="pt" data-tip="SemCurve ${d.cfgPoint.label}: ${d.cfgPoint.y.toFixed(2)} dB @ ${d.cfgPoint.x.toFixed(2)}×">
            <circle cx="${sx(d.cfgPoint.x)}" cy="${sy(d.cfgPoint.y)}" r="7" fill="#147a38" stroke="#ffffff" stroke-width="2"/>
            <text x="${sx(d.cfgPoint.x) - 8}" y="${sy(d.cfgPoint.y) - 10}" text-anchor="end" font-size="10.5" font-weight="700" fill="#147a38">SemCurve (CFG)</text>
          </g>
        ` : ''}
        <text x="${pad.l + pw / 2}" y="${H - 6}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#3d424d">End-to-end DiT Speedup (×) →</text>
        <text x="14" y="${pad.t + ph / 2}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#3d424d" transform="rotate(-90 14 ${pad.t + ph / 2})">PSNR vs. Dense (dB) →</text>
      </svg>
      <div class="chart-tooltip"></div>
    `;

    bindTooltips(container);
  }

  tabs.querySelectorAll('.mini-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      active = btn.dataset.key;
      tabs.querySelectorAll('.mini-tab').forEach(b => b.classList.toggle('active', b === btn));
      draw();
    });
  });

  draw();
}

// ============================================================ 6. LATENCY BREAKDOWN
function initLatencyChart() {
  const container = document.getElementById('chart-latency');
  const tabs = document.getElementById('latency-tabs');
  if (!container || !tabs) return;

  let active = 'wan_t2v';

  function draw() {
    const d = LATENCY_DATA[active];
    const W = 500, H = 300;
    const pad = { l: 84, r: 58, t: 36, b: 36 };
    const pw = W - pad.l - pad.r;
    const rowH = 42;

    const sx = v => (v / d.maxVal) * pw;

    const legend = LATENCY_LABELS.map((l, idx) => {
      const lx = 14 + idx * 95;
      return `<rect x="${lx}" y="8" width="9" height="9" rx="2" fill="${l.color}"/>
              <text x="${lx + 13}" y="16" font-size="9.8" fill="#3d424d">${l.key}</text>`;
    }).join('');

    const bars = d.bars.map((b, i) => {
      const y = pad.t + i * rowH + 6;
      let cx = pad.l;
      const total = b.segs.reduce((a, c) => a + c, 0);
      const rects = b.segs.map((v, sIdx) => {
        if (!v) return '';
        const w = sx(v);
        const pct = ((v / total) * 100).toFixed(1);
        const r = `<rect class="pt" data-tip="${b.name} · ${LATENCY_LABELS[sIdx].key}: ${v}s (${pct}%)" x="${cx}" y="${y}" width="${Math.max(w, 1)}" height="22" fill="${LATENCY_LABELS[sIdx].color}"/>`;
        cx += w;
        return r;
      }).join('');
      return `
        <text x="${pad.l - 10}" y="${y + 15}" text-anchor="end" font-size="12" font-weight="${b.ours ? '700' : '500'}" fill="${b.ours ? '#6c3fb8' : '#111318'}">${b.name}</text>
        ${rects}
        <text x="${cx + 7}" y="${y + 15}" font-family="IBM Plex Mono, monospace" font-size="11.5" font-weight="${b.ours ? '700' : '500'}" fill="${b.ours ? '#147a38' : '#3d424d'}">${b.tag}</text>
      `;
    }).join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" aria-label="Per-prompt DiT latency breakdown">
        ${legend}
        ${[0, 1000, 2000, 3000, 4000, 5000].filter(v => v <= d.maxVal).map(v => {
          const x = pad.l + sx(v);
          return `<line x1="${x}" y1="${pad.t}" x2="${x}" y2="${pad.t + d.bars.length * rowH}" stroke="#eceef1"/>
                  <text x="${x}" y="${H - 12}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10" fill="#686e7b">${v.toLocaleString()}s</text>`;
        }).join('')}
        ${bars}
      </svg>
      <div class="chart-tooltip"></div>
    `;

    bindTooltips(container);
  }

  tabs.querySelectorAll('.mini-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      active = btn.dataset.key;
      tabs.querySelectorAll('.mini-tab').forEach(b => b.classList.toggle('active', b === btn));
      draw();
    });
  });

  draw();
}

function bindTooltips(container) {
  const tip = container.querySelector('.chart-tooltip');
  if (!tip) return;
  container.querySelectorAll('.pt').forEach(el => {
    el.style.cursor = 'pointer';
    el.addEventListener('mouseenter', () => {
      tip.textContent = el.dataset.tip;
      tip.style.opacity = '1';
    });
    el.addEventListener('mousemove', e => {
      const rect = container.getBoundingClientRect();
      tip.style.left = Math.min(rect.width - 180, Math.max(8, e.clientX - rect.left + 12)) + 'px';
      tip.style.top = Math.max(4, e.clientY - rect.top - 34) + 'px';
    });
    el.addEventListener('mouseleave', () => {
      tip.style.opacity = '0';
    });
  });
}

// ============================================================ 7. COPY & MODAL & SCROLLSPY
function initCopyButtons() {
  document.querySelectorAll('.copy[data-copy]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const target = document.getElementById(btn.dataset.copy);
      if (!target) return;
      try {
        await navigator.clipboard.writeText(target.textContent.trim());
        const prev = btn.textContent;
        btn.textContent = 'Copied';
        setTimeout(() => { btn.textContent = prev; }, 1600);
      } catch (_) {}
    });
  });
}

function initModal() {
  const modal = document.getElementById('modal');
  const imgEl = document.getElementById('modal-img');
  const metaEl = document.getElementById('modal-meta');
  if (!modal) return;

  function openModal(src, cap) {
    imgEl.src = src;
    metaEl.textContent = cap || '';
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  document.addEventListener('click', e => {
    const trigger = e.target.closest('[data-zoom]');
    if (trigger) {
      e.preventDefault();
      openModal(trigger.dataset.zoom, trigger.dataset.cap || trigger.getAttribute('alt') || '');
    } else if (e.target.closest('[data-close]')) {
      closeModal();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !modal.hidden) closeModal();
  });
}

function initScrollSpy() {
  const links = [...document.querySelectorAll('.toplinks a')];
  const sections = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if (!sections.length) return;

  const obs = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        links.forEach(l => l.classList.toggle('active', l.getAttribute('href') === '#' + entry.target.id));
      }
    });
  }, { rootMargin: '-30% 0px -60% 0px' });

  sections.forEach(s => obs.observe(s));
}
