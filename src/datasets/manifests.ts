import subscriptionsV2 from "./subscriptions/upgrade-v2.sql?raw";
import ecommerceV2 from "./ecommerce/upgrade-v2.sql?raw";
import bankingV2 from "./banking/upgrade-v2.sql?raw";
import educationV2 from "./education/upgrade-v2.sql?raw";
import healthcareV2 from "./healthcare/upgrade-v2.sql?raw";
import softwareQaV2 from "./software-qa/upgrade-v2.sql?raw";
import companySchema from "./company/schema.sql?raw";
import companySeed from "./company/seed.sql?raw";
import companyV2 from "./company/upgrade-v2.sql?raw";
import subscriptionsSchema from "./subscriptions/schema.sql?raw";
import subscriptionsSeed from "./subscriptions/seed.sql?raw";
import softwareQaSchema from "./software-qa/schema.sql?raw";
import softwareQaSeed from "./software-qa/seed.sql?raw";
import ecommerceSchema from "./ecommerce/schema.sql?raw";
import ecommerceSeed from "./ecommerce/seed.sql?raw";
import bankingSchema from "./banking/schema.sql?raw";
import bankingSeed from "./banking/seed.sql?raw";
import educationSchema from "./education/schema.sql?raw";
import educationSeed from "./education/seed.sql?raw";
import healthcareSchema from "./healthcare/schema.sql?raw";
import healthcareSeed from "./healthcare/seed.sql?raw";

export const legacyChecksums = {
  company: "11d88b21761cef90ae8df5c94c73be4f667c21a544fab52d8863baaaa8635ec7",
  subscriptions:
    "8b4320f236db706356639b14b171eb4b0903d873a97549ef7fe0a393313c32fd",
  ecommerce: "0ef528c73528105047261b7e87fbd9ccd295db938b6a65ec34ea3235b869fc7e",
  banking: "05ec9cc83f7088ab241675b2691eb7994bbd3090d318755025aee7e54fd5cf15",
  education: "a3d5ce6b242b71b760d3a6d5cd8df1db39c1f1eeb8f5c80405e74b19054f5b89",
  healthcare:
    "02221ea15ec527630ec129eac41d21cf9a208cda3181ae69fc2c83b5b3ebed78",
  "software-qa":
    "dd89f3ce04cd1f03df7a0d9130c342f47819920313d95b2335914eb6b40c1c43",
} as const;

export const companyV1 = {
  id: "company",
  title: "Company",
  description: "Staff, departments, projects, and attendance",
  version: 1,
  dialect: "PostgreSQL",
  schema: companySchema,
  seed: companySeed,
  counts: {
    departments: 4,
    employees: 12,
    locations: 3,
    salary_grades: 4,
    projects: 4,
    assignments: 12,
    attendance: 540,
    salary_history: 11,
  },
} as const;

// Keep version 1 byte-for-byte reproducible for grading and older snapshots.
const originalLabs = [
  {
    id: "subscriptions",
    title: "Subscriptions",
    description:
      "Monthly plans, churn windows, unpaid invoices, split captures and payment retries",
    version: 1,
    dialect: "PostgreSQL",
    schema: subscriptionsSchema,
    seed: subscriptionsSeed,
    counts: {
      plans: 3,
      customers: 120,
      subscriptions: 96,
      invoices: 352,
      payments: 395,
    },
  },
  {
    id: "ecommerce",
    title: "E-commerce",
    description: "Products, orders, and fulfillment",
    version: 1,
    dialect: "PostgreSQL",
    schema: ecommerceSchema,
    seed: ecommerceSeed,
    counts: {
      customers: 60,
      categories: 10,
      products: 90,
      orders: 240,
      order_items: 520,
      payments: 110,
      returns: 20,
      inventory: 90,
      shipments: 50,
      addresses: 60,
    },
  },
  {
    id: "banking",
    title: "Banking",
    description: "Accounts, ledger activity, and loans",
    version: 1,
    dialect: "PostgreSQL",
    schema: bankingSchema,
    seed: bankingSeed,
    counts: {
      customers: 45,
      branches: 6,
      account_types: 3,
      accounts: 80,
      transactions: 360,
      loans: 20,
      repayments: 50,
    },
  },
  {
    id: "education",
    title: "Education",
    description: "Courses, exams, and enrollments",
    version: 1,
    dialect: "PostgreSQL",
    schema: educationSchema,
    seed: educationSeed,
    counts: {
      departments: 8,
      students: 90,
      teachers: 24,
      courses: 24,
      enrollments: 240,
      exams: 48,
      results: 260,
    },
  },
  {
    id: "healthcare",
    title: "Healthcare",
    description: "Synthetic visits, treatments, and billing",
    version: 1,
    dialect: "PostgreSQL",
    schema: healthcareSchema,
    seed: healthcareSeed,
    counts: {
      departments: 12,
      patients: 80,
      doctors: 30,
      appointments: 160,
      treatments: 130,
      prescriptions: 70,
      invoices: 85,
      payments: 57,
    },
  },
  {
    id: "software-qa",
    title: "Software QA",
    description: "Releases, regression results, and staging defects",
    version: 1,
    dialect: "PostgreSQL",
    schema: softwareQaSchema,
    seed: softwareQaSeed,
    counts: {
      projects: 2,
      releases: 2,
      builds: 10,
      testers: 3,
      test_cases: 20,
      test_runs: 50,
      test_results: 500,
      defects: 12,
      customer_staging: 5,
    },
  },
] as const;
export const legacyDatasets = [companyV1, ...originalLabs] as const;

export const fixtureChecksums = {
  company: "f4164397b72935cbcf461eac8a3004a89f1dc371209573253120d921b05a73b0",
  subscriptions:
    "e32b8ca0f72fde9cba2f6751e86d1a1bfdfbfd3763000dc4903301049b71fd23",
  ecommerce: "21594747599cff9626975d7693ae674dc2bb4cbcd6806e6b94dc79b04954b080",
  banking: "bde6c8f64cd5f603d9eeb86da44e3be51c489f5c5617c887a386d52b14dcb44d",
  education: "957fd2e5403fde88ef9a2fc164011b632e2c74d8bd5a2c52f3e2834d198e91fd",
  healthcare:
    "dc311e8a5975788650ccd6d7b4c60ab200377d8e13716ccdef2a7682ca69d228",
  "software-qa":
    "04b586c8605d4357b93937dd7025a7e8b5a3eb19e942222b705d9d7c2c2255af",
} as const;

const additions = {
  subscriptions: {
    sql: subscriptionsV2,
    counts: {
      plans: 6,
      customers: 480,
      subscriptions: 396,
      invoices: 1972,
      payments: 2217,
    },
  },
  ecommerce: {
    sql: ecommerceV2,
    counts: {
      customers: 240,
      categories: 16,
      products: 210,
      orders: 720,
      order_items: 1960,
      payments: 530,
      returns: 60,
      inventory: 210,
      shipments: 410,
      addresses: 240,
    },
  },
  banking: {
    sql: bankingV2,
    counts: {
      customers: 225,
      branches: 12,
      account_types: 6,
      accounts: 320,
      transactions: 3240,
      loans: 110,
      repayments: 320,
    },
  },
  education: {
    sql: educationV2,
    counts: {
      departments: 12,
      students: 270,
      teachers: 36,
      courses: 48,
      enrollments: 780,
      exams: 96,
      results: 1340,
    },
  },
  healthcare: {
    sql: healthcareV2,
    counts: {
      departments: 18,
      patients: 260,
      doctors: 54,
      appointments: 664,
      treatments: 466,
      prescriptions: 238,
      invoices: 505,
      payments: 477,
    },
  },
  "software-qa": {
    sql: softwareQaV2,
    counts: {
      projects: 5,
      releases: 8,
      builds: 28,
      testers: 12,
      test_cases: 68,
      test_runs: 158,
      test_results: 2228,
      defects: 140,
      customer_staging: 101,
    },
  },
} as const;

export const datasets = [
  {
    ...companyV1,
    version: 2,
    description: "Teams, projects, salary changes and skills",
    seed: companySeed + "\n" + companyV2,
    counts: {
      ...companyV1.counts,
      salary_history: 15,
      skills: 7,
      employee_skills: 18,
    },
  },

  ...originalLabs.map((lab) => ({
    ...lab,
    version: 2 as const,
    seed: lab.seed + "\n" + additions[lab.id].sql,
    counts: additions[lab.id].counts,
  })),
] as const;

export function expansionFor(dataset: DatasetId, version: number) {
  if (version !== 1 || dataset === "empty" || dataset === "company") return;
  return additions[dataset];
}

export type DatasetId = "empty" | (typeof datasets)[number]["id"];
export const datasetOptions = [
  {
    id: "empty" as const,
    title: "Empty workspace",
    description: "Start with a blank PostgreSQL database",
  },
  ...datasets,
];

export const starterSql = `-- Explore employees and their departments
SELECT
    e.emp_id,
    e.name AS employee,
    d.name AS department,
    e.salary,
    e.hired_on
FROM public.employees AS e
LEFT JOIN public.departments AS d ON d.dept_id = e.dept_id
ORDER BY e.salary DESC NULLS LAST, e.emp_id;`;

export function seedFor(id: DatasetId, version: number) {
  if (id === "empty") return "";
  const dataset = [...datasets, ...legacyDatasets].find(
    (entry) => entry.id === id && entry.version === version,
  );
  if (!dataset) throw new Error("That dataset version is unavailable.");
  return dataset.schema + "\n" + dataset.seed;
}
