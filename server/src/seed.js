import { db, run, get } from './db.js';

async function seed() {
  await run('PRAGMA foreign_keys = OFF');
  await run('DROP TABLE IF EXISTS milestones');
  await run('DROP TABLE IF EXISTS risks');
  await run('DROP TABLE IF EXISTS initiative_updates');
  await run('DROP TABLE IF EXISTS initiatives');
  await run('DROP TABLE IF EXISTS value_groups');
  await run('DROP TABLE IF EXISTS master_data');
  await run('PRAGMA foreign_keys = ON');

  await run(`CREATE TABLE value_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE master_data (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    value TEXT NOT NULL,
    sort_order INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(type, value)
  )`);

  await run(`CREATE TABLE initiatives (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    value_group_id INTEGER NOT NULL,
    plant TEXT NOT NULL,
    category TEXT NOT NULL,
    owner TEXT NOT NULL,
    value_potential REAL NOT NULL DEFAULT 0,
    target_value REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Not Started',
    baseline_metric REAL,
    improved_metric REAL,
    metric_unit TEXT,
    recurring TEXT DEFAULT 'Recurring',
    confidence TEXT DEFAULT 'High',
    description TEXT,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(value_group_id) REFERENCES value_groups(id)
  )`);

  await run(`CREATE TABLE initiative_updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    initiative_id INTEGER NOT NULL,
    period TEXT NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0,
    value_generated REAL NOT NULL DEFAULT 0,
    remarks TEXT,
    updated_by TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(initiative_id, period),
    FOREIGN KEY(initiative_id) REFERENCES initiatives(id)
  )`);

  await run(`CREATE TABLE risks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    amount_at_risk REAL NOT NULL,
    severity TEXT NOT NULL,
    details TEXT NOT NULL
  )`);

  await run(`CREATE TABLE milestones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    initiative_name TEXT NOT NULL,
    milestone TEXT NOT NULL,
    planned_date TEXT NOT NULL,
    actual_date TEXT,
    deviation TEXT,
    status TEXT NOT NULL
  )`);

  const masterRows = {
    plant: ['SMS', 'HSM', 'CRM', 'WRM', 'BRM', 'Iron Zone'],
    category: ['Production Gain', 'Cost Reduction', 'Energy Saving', 'Working Capital', 'Yield Improvement', 'Quality Cost'],
    status: ['On Track', 'At Risk', 'Delayed', 'Not Started'],
    recurring: ['Recurring', 'One-time', 'Sustained'],
    confidence: ['High', 'Medium', 'Low'],
    metric_unit: ['kcal/kg', 'MT/day', '%', '₹/t', 'Gcal/t', 'delay hrs/day', 'days inventory', 'schedule adherence %']
  };
  for (const [type, values] of Object.entries(masterRows)) {
    for (let idx = 0; idx < values.length; idx++) await run('INSERT INTO master_data (type, value, sort_order) VALUES (?, ?, ?)', [type, values[idx], idx + 1]);
  }

  const valueGroups = [
    ['Throughput Growth', 'Additional production, capacity, or schedule adherence'],
    ['Cost Productivity', 'Conversion cost, consumables, manpower, or maintenance cost reduction'],
    ['Energy & Utilities', 'Fuel, power, gas, oxygen, steam, or utility reduction'],
    ['Quality & Yield', 'Rejection, rework, diversion reduction or yield improvement'],
    ['Working Capital', 'Inventory, WIP, cycle time, or cash lock-up reduction']
  ];
  for (const row of valueGroups) await run('INSERT INTO value_groups (name, description) VALUES (?, ?)', row);
  const gid = async (name) => (await get('SELECT id FROM value_groups WHERE name = ?', [name])).id;

  const initiatives = [
    ['Fuel Optimization', await gid('Cost Productivity'), 'SMS', 'Cost Reduction', 'Ops Head', 22, 25, 'On Track', 580, 540, 'kcal/kg', 'Recurring', 'High', 'Reduce fuel consumption through operating parameter optimization'],
    ['PSI Scheduling Optimization', await gid('Throughput Growth'), 'CRM', 'Production Gain', 'IT Lead', 20, 22, 'At Risk', 82, 91, 'schedule adherence %', 'Recurring', 'Medium', 'Improve planning-to-execution adherence'],
    ['Yield Improvement Model', await gid('Quality & Yield'), 'HSM', 'Yield Improvement', 'QA Head', 18, 20, 'Delayed', 96.2, 97.1, '%', 'Recurring', 'Medium', 'ML-based yield improvement and defect prevention'],
    ['Energy Mix Optimization', await gid('Energy & Utilities'), 'SMS', 'Energy Saving', 'Energy Lead', 12, 12, 'On Track', 6.8, 6.2, 'Gcal/t', 'Recurring', 'High', 'Optimize energy mix and utility consumption'],
    ['Inventory Visibility', await gid('Working Capital'), 'CRM', 'Working Capital', 'SCM Lead', 9, 11, 'On Track', 14, 10, 'days inventory', 'Recurring', 'Medium', 'Reduce inventory blind spots and cycle time']
  ];
  for (const row of initiatives) {
    await run(`INSERT INTO initiatives (name,value_group_id,plant,category,owner,value_potential,target_value,status,baseline_metric,improved_metric,metric_unit,recurring,confidence,description)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, row);
  }

  const initId = async (name) => (await get('SELECT id FROM initiatives WHERE name = ?', [name])).id;
  const updates = [
    [await initId('Fuel Optimization'), '2024-01', 40, 3, 'Initial stabilization', 'PM'], [await initId('Fuel Optimization'), '2024-02', 55, 4, 'Scale up in SMS', 'PM'], [await initId('Fuel Optimization'), '2024-03', 70, 5, 'Sustained benefit', 'PM'], [await initId('Fuel Optimization'), '2024-04', 85, 6, 'Full adoption', 'PM'],
    [await initId('PSI Scheduling Optimization'), '2024-02', 25, 2, 'Pilot started', 'PM'], [await initId('PSI Scheduling Optimization'), '2024-03', 45, 3, 'Schedule exchange live', 'PM'], [await initId('PSI Scheduling Optimization'), '2024-04', 70, 7, 'Parallel run benefits', 'PM'],
    [await initId('Yield Improvement Model'), '2024-03', 30, 2, 'Model validation', 'PM'], [await initId('Yield Improvement Model'), '2024-04', 60, 4, 'Partial deployment', 'PM'],
    [await initId('Energy Mix Optimization'), '2024-01', 35, 2, 'Baseline locked', 'PM'], [await initId('Energy Mix Optimization'), '2024-02', 55, 2, 'Control actions live', 'PM'], [await initId('Energy Mix Optimization'), '2024-04', 75, 4, 'Sustained trend', 'PM'],
    [await initId('Inventory Visibility'), '2024-04', 80, 7, 'Inventory transparency achieved', 'PM']
  ];
  for (const row of updates) await run('INSERT INTO initiative_updates (initiative_id, period, progress, value_generated, remarks, updated_by) VALUES (?, ?, ?, ?, ?, ?)', row);

  for (const row of [
    ['Delayed initiatives', 8, 'High', '3 initiatives have delayed milestones and may miss value realization window'],
    ['Gap vs target', 5, 'Medium', '2 initiatives are under-delivering against committed target'],
    ['Integration dependency', 0, 'Medium', 'SAP/MES dependency is impacting 2 initiatives']
  ]) await run('INSERT INTO risks (title, amount_at_risk, severity, details) VALUES (?, ?, ?, ?)', row);

  for (const row of [
    ['PSI Scheduling Optimization', 'Go-live Phase 1', '2024-04-20', '2024-04-22', '+2 days', 'At Risk'],
    ['Yield Improvement Model', 'Model Deployment', '2024-05-10', null, 'Pending', 'Delayed'],
    ['Fuel Optimization', 'Scale-up Phase', '2024-05-25', null, 'Pending', 'At Risk']
  ]) await run('INSERT INTO milestones (initiative_name, milestone, planned_date, actual_date, deviation, status) VALUES (?, ?, ?, ?, ?, ?)', row);

  console.log('SQLite database seeded successfully with initiative master and monthly update tables.');
  db.close();
}

seed().catch(err => { console.error(err); db.close(); process.exit(1); });
