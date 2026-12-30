/**
 * In-browser ranking ensemble: a CART decision tree, a random forest and a
 * ridge regression, trained once on a small synthetic set of hangout outcomes.
 *
 * The training labels come from a hand-written utility function (budget fit,
 * distance fit, dietary/category fit, quality, data richness) plus noise, so the
 * models learn a smooth, non-linear ranking surface instead of hand-tuned
 * weights. Everything runs on the device: no model files, no network calls.
 */

export const FEATURE_COUNT = 7;

export interface EnsembleScore {
  /** 0-100 headline match score. */
  score: number;
  forest: number;
  tree: number;
  regression: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ground-truth "would this group enjoy it" utility, from 0 to 1. */
function utility(features: number[]): number {
  const [budgetFit, distanceFit, headroom, categoryFit, dietFit, quality, richness] = features;
  const value =
    0.34 * Math.pow(budgetFit, 1.2) +
    0.26 * Math.pow(distanceFit, 0.85) +
    0.16 * quality +
    0.11 * categoryFit +
    0.09 * dietFit +
    0.04 * richness;
  const friction =
    0.22 * (1 - budgetFit) * (0.5 + 0.5 * (1 - headroom)) +
    0.14 * (1 - distanceFit) * (1 - categoryFit) +
    0.1 * (1 - dietFit) * (1 - categoryFit);
  return clamp01(value - friction);
}

/* ------------------------------- decision tree ------------------------------ */

interface TreeNode {
  feature: number;
  threshold: number;
  probability: number;
  left: TreeNode | null;
  right: TreeNode | null;
}

interface TreeOptions {
  maxDepth: number;
  minLeaf: number;
  mtry: number;
  rng: () => number;
  /** Bootstrap sample (row indices); defaults to every row. */
  rows?: number[];
}

class DecisionTree {
  private root: TreeNode | null = null;

  fit(x: number[][], y: number[], options: TreeOptions): void {
    const rows = options.rows ?? x.map((_, index) => index);
    this.root = grow(x, y, rows, 0, options);
  }

  predict(features: number[]): number {
    let node = this.root;
    if (!node) return 0;
    while (node.left !== null && node.right !== null) {
      node = features[node.feature] <= node.threshold ? node.left : node.right;
    }
    return node.probability;
  }
}

function impurity(probability: number): number {
  return probability * (1 - probability);
}

function meanLabel(y: number[], rows: number[]): number {
  if (rows.length === 0) return 0;
  let total = 0;
  for (const row of rows) total += y[row];
  return total / rows.length;
}

function grow(
  x: number[][],
  y: number[],
  rows: number[],
  depth: number,
  options: TreeOptions,
): TreeNode {
  const probability = meanLabel(y, rows);
  const leaf: TreeNode = {
    feature: -1,
    threshold: 0,
    probability,
    left: null,
    right: null,
  };

  if (
    depth >= options.maxDepth ||
    rows.length < options.minLeaf * 2 ||
    probability <= 0.02 ||
    probability >= 0.98
  ) {
    return leaf;
  }

  const features: number[] = [];
  const wanted = Math.min(options.mtry, FEATURE_COUNT);
  while (features.length < wanted) {
    const candidate = Math.floor(options.rng() * FEATURE_COUNT);
    if (!features.includes(candidate)) features.push(candidate);
  }

  const parent = impurity(probability);
  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const feature of features) {
    const values = Array.from(new Set(rows.map((row) => x[row][feature]))).sort(
      (a, b) => a - b,
    );
    if (values.length < 2) continue;

    const cuts = Math.min(8, values.length - 1);
    for (let step = 1; step <= cuts; step += 1) {
      const index = Math.floor((step * values.length) / (cuts + 1));
      if (index <= 0 || index >= values.length) continue;
      const threshold = (values[index - 1] + values[index]) / 2;

      const left: number[] = [];
      const right: number[] = [];
      for (const row of rows) {
        if (x[row][feature] <= threshold) left.push(row);
        else right.push(row);
      }
      if (left.length < options.minLeaf || right.length < options.minLeaf) continue;

      const leftProbability = meanLabel(y, left);
      const rightProbability = meanLabel(y, right);
      const gain =
        parent -
        (left.length * impurity(leftProbability) + right.length * impurity(rightProbability)) /
          rows.length;

      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = feature;
        bestThreshold = threshold;
        bestLeft = left;
        bestRight = right;
      }
    }
  }

  if (bestFeature < 0 || bestGain < 1e-5) return leaf;

  return {
    feature: bestFeature,
    threshold: bestThreshold,
    probability,
    left: grow(x, y, bestLeft, depth + 1, options),
    right: grow(x, y, bestRight, depth + 1, options),
  };
}

/* -------------------------------- random forest ----------------------------- */

class RandomForest {
  private trees: DecisionTree[] = [];

  fit(
    x: number[][],
    y: number[],
    options: { trees: number; maxDepth: number; minLeaf: number; mtry: number; rng: () => number },
  ): void {
    this.trees = [];
    for (let index = 0; index < options.trees; index += 1) {
      const rows: number[] = [];
      for (let row = 0; row < x.length; row += 1) {
        rows.push(Math.floor(options.rng() * x.length));
      }
      const tree = new DecisionTree();
      tree.fit(x, y, {
        maxDepth: options.maxDepth,
        minLeaf: options.minLeaf,
        mtry: options.mtry,
        rng: options.rng,
        rows,
      });
      this.trees.push(tree);
    }
  }

  predict(features: number[]): number {
    if (this.trees.length === 0) return 0;
    let total = 0;
    for (const tree of this.trees) total += tree.predict(features);
    return total / this.trees.length;
  }
}

/* ------------------------------ ridge regression ---------------------------- */

function solve(matrix: number[][], vector: number[]): number[] {
  const size = vector.length;
  const a = matrix.map((row) => [...row]);
  const b = [...vector];

  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(a[row][column]) > Math.abs(a[pivot][column])) pivot = row;
    }
    if (Math.abs(a[pivot][column]) < 1e-9) return new Array(size).fill(0);
    [a[column], a[pivot]] = [a[pivot], a[column]];
    [b[column], b[pivot]] = [b[pivot], b[column]];

    for (let row = column + 1; row < size; row += 1) {
      const factor = a[row][column] / a[column][column];
      if (factor === 0) continue;
      for (let col = column; col < size; col += 1) a[row][col] -= factor * a[column][col];
      b[row] -= factor * b[column];
    }
  }

  const weights = new Array(size).fill(0);
  for (let row = size - 1; row >= 0; row -= 1) {
    let total = b[row];
    for (let col = row + 1; col < size; col += 1) total -= a[row][col] * weights[col];
    weights[row] = total / a[row][row];
  }
  return weights;
}

class RidgeRegression {
  private weights: number[] = [];

  fit(x: number[][], y: number[], lambda = 0.04): void {
    const size = FEATURE_COUNT + 1;
    const normal = Array.from({ length: size }, () => new Array(size).fill(0));
    const target = new Array(size).fill(0);

    for (let row = 0; row < x.length; row += 1) {
      const design = [1, ...x[row]];
      for (let i = 0; i < size; i += 1) {
        target[i] += design[i] * y[row];
        for (let j = 0; j < size; j += 1) normal[i][j] += design[i] * design[j];
      }
    }

    for (let i = 1; i < size; i += 1) normal[i][i] += lambda;
    normal[0][0] += 1e-6;
    this.weights = solve(normal, target);
  }

  predict(features: number[]): number {
    if (this.weights.length === 0) return 0;
    let total = this.weights[0];
    for (let index = 0; index < FEATURE_COUNT; index += 1) {
      total += this.weights[index + 1] * features[index];
    }
    return clamp01(total);
  }
}

/* ---------------------------------- training -------------------------------- */

interface TrainedEnsemble {
  forest: RandomForest;
  tree: DecisionTree;
  regression: RidgeRegression;
}

const SAMPLE_COUNT = 860;

function train(): TrainedEnsemble {
  const rng = mulberry32(20260406);
  const x: number[][] = [];
  const y: number[] = [];

  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    const features = [
      rng(),
      rng(),
      rng(),
      rng() < 0.72 ? 1 : 0.15,
      rng() < 0.62 ? 1 : 0.1,
      rng(),
      rng(),
    ];
    const noisy = utility(features) + (rng() - 0.5) * 0.09;
    x.push(features);
    y.push(noisy > 0.55 ? 1 : 0);
  }

  const forest = new RandomForest();
  forest.fit(x, y, { trees: 26, maxDepth: 5, minLeaf: 14, mtry: 3, rng });

  const tree = new DecisionTree();
  tree.fit(x, y, { maxDepth: 4, minLeaf: 18, mtry: FEATURE_COUNT, rng });

  const regression = new RidgeRegression();
  regression.fit(x, y, 0.06);

  return { forest, tree, regression };
}

let cached: TrainedEnsemble | null = null;

function ensemble(): TrainedEnsemble {
  if (!cached) cached = train();
  return cached;
}

/**
 * Scores one place's feature vector.
 * The headline number blends the forest probability with the single-tree
 * probability and the regression's predicted satisfaction.
 */
export function mlFit(features: number[]): EnsembleScore {
  const model = ensemble();
  const forest = model.forest.predict(features);
  const tree = model.tree.predict(features);
  const regression = model.regression.predict(features);
  const blended = 0.5 * forest + 0.3 * tree + 0.2 * regression;
  return {
    score: Math.round(40 + 60 * clamp01(blended)),
    forest,
    tree,
    regression,
  };
}

export const ML_MODEL_LABEL = "random forest + decision tree + ridge regression";

/* ----------------------------- diet keyword model --------------------------- */

/**
 * A small learned keyword model for veg / non-veg detection. It is trained on
 * seed keywords for each diet and turns text into word plus character n-gram
 * features, so spellings the seeds never list ("biriyani", "mandhi", "udupi")
 * still match the nearest learned keywords. It runs fully on the device.
 */

export type LearnedDiet = "veg" | "nonveg" | "both" | "unknown";

export interface DietReading {
  diet: LearnedDiet;
  veg: number;
  nonveg: number;
}

const VEG_SEEDS = [
  "veg",
  "vegetarian",
  "vegan",
  "jain",
  "shakahari",
  "satvik",
  "sattvic",
  "udupi",
  "bhavan",
  "sagar",
  "a2b",
  "adigas",
  "mtr",
  "maiyas",
  "kamat",
  "darshini",
  "sangeetha",
  "saravana",
  "vasudev",
  "upahara",
  "brahmin",
  "marwadi",
  "rajasthani",
  "gujarati",
  "dosa",
  "idli",
  "vada",
  "uttapam",
  "paneer",
  "tiffin",
  "tiffins",
  "appam",
  "puttu",
  "thali",
  "bhog",
  "prasad",
  "chaat",
  "bhel",
  "misal",
  "dhokla",
  "khaman",
  "samosa",
  "kachori",
  "pakora",
  "mithai",
  "sweets",
  "milkshake",
  "falooda",
  "lassi",
  "annapoorna",
  "annapurna",
  "aavin",
  "amul",
  "nandini",
];

const NONVEG_SEEDS = [
  "chicken",
  "mutton",
  "lamb",
  "beef",
  "pork",
  "bacon",
  "ham",
  "sausage",
  "fish",
  "seafood",
  "prawn",
  "prawns",
  "crab",
  "squid",
  "lobster",
  "oyster",
  "meen",
  "egg",
  "omelette",
  "anda",
  "biryani",
  "biriyani",
  "briyani",
  "buhari",
  "kushka",
  "mandhi",
  "mandi",
  "alfaham",
  "shawarma",
  "shaurma",
  "doner",
  "kebab",
  "kabab",
  "seekh",
  "tikka",
  "tandoori",
  "reshami",
  "murgh",
  "machli",
  "gosht",
  "keema",
  "kheema",
  "haleem",
  "nihari",
  "paya",
  "grill",
  "grilled",
  "bbq",
  "barbeque",
  "barbecue",
  "steak",
  "steakhouse",
  "meat",
  "meatballs",
  "ribs",
  "mughlai",
  "chettinad",
  "nalli",
];

function dietFeatures(text: string): string[] {
  const clean = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
  const words = clean.split(/[^a-z0-9]+/).filter((word) => word.length >= 2);
  const features = new Set<string>();
  for (const word of words) {
    features.add(`w:${word}`);
    const padded = `^${word}$`;
    for (let size = 4; size <= 5; size += 1) {
      for (let start = 0; start + size <= padded.length; start += 1) {
        features.add(`c:${padded.slice(start, start + size)}`);
      }
    }
  }
  return [...features];
}

let dietWeights: Map<string, number> | null = null;

function dietModel(): Map<string, number> {
  if (dietWeights) return dietWeights;
  const veg = new Map<string, number>();
  const nonveg = new Map<string, number>();
  const count = (target: Map<string, number>, text: string) => {
    for (const feature of dietFeatures(text)) {
      target.set(feature, (target.get(feature) ?? 0) + 1);
    }
  };
  VEG_SEEDS.forEach((seed) => count(veg, seed));
  NONVEG_SEEDS.forEach((seed) => count(nonveg, seed));

  const weights = new Map<string, number>();
  const all = new Set([...veg.keys(), ...nonveg.keys()]);
  for (const feature of all) {
    const v = veg.get(feature) ?? 0;
    const n = nonveg.get(feature) ?? 0;
    // Features seen in both diets say nothing about the diet.
    if (v > 0 && n > 0) continue;
    const pVeg = (v + 0.25) / (VEG_SEEDS.length + 0.5);
    const pNonVeg = (n + 0.25) / (NONVEG_SEEDS.length + 0.5);
    weights.set(feature, Math.log(pVeg / pNonVeg));
  }
  dietWeights = weights;
  return weights;
}

/** Reads a place name, cuisine or description and returns its learned diet. */
export function readDietKeyword(text: string): DietReading {
  const weights = dietModel();
  // "non veg" / "non-veg" is a non-veg marker, not a veg keyword.
  const clean = text.replace(/non[\s_-]?veg/gi, " ");
  let veg = 0;
  let nonveg = 0;
  for (const feature of dietFeatures(clean)) {
    const weight = weights.get(feature);
    if (weight === undefined) continue;
    if (weight > 0) veg += weight;
    else nonveg -= weight;
  }
  const threshold = 2.2;
  const vegStrong = veg >= threshold;
  const nonVegStrong = nonveg >= threshold;
  if (vegStrong && nonVegStrong) {
    // A small accidental match (shared letters) should not turn a clear veg
    // place into "both". Only a close contest means the place serves both.
    if (veg > nonveg * 2.5) return { diet: "veg", veg, nonveg };
    if (nonveg > veg * 2.5) return { diet: "nonveg", veg, nonveg };
    return { diet: "both", veg, nonveg };
  }
  if (vegStrong) return { diet: "veg", veg, nonveg };
  if (nonVegStrong) return { diet: "nonveg", veg, nonveg };
  return { diet: "unknown", veg, nonveg };
}
