import express from 'express';
import cors from 'cors';
import { all, get, run } from './db.js';

const app = express();
const PORT = process.env.PORT || 4000;
const MASTER_TYPES = ['plant', 'category', 'status', 'recurring', 'confidence', 'metric_unit'];

app.use(cors());
app.use(express.json());
app.get('/api/health', (_, res) => res.json({ ok: true }));

async function ensureSchema() {
  await run(`CREATE TABLE IF NOT EXISTS initiative_updates (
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
}

async function settingsPayload() {
  const valueGroups = await all('SELECT * FROM value_groups WHERE is_active = 1 ORDER BY name');
  const rows = await all('SELECT * FROM master_data WHERE is_active = 1 ORDER BY type, sort_order, value');
  const masters = MASTER_TYPES.reduce((acc, type) => ({ ...acc, [type]: [] }), {});
  for (const row of rows) masters[row.type]?.push(row);
  return { valueGroups, masters, masterTypes: MASTER_TYPES };
}

const initiativeSelect = `
  SELECT i.*, vg.name AS value_group,
    COALESCE(SUM(u.value_generated),0) AS value_delivered,
    COALESCE((SELECT progress FROM initiative_updates u2 WHERE u2.initiative_id=i.id ORDER BY u2.period DESC, u2.id DESC LIMIT 1),0) AS progress,
    COALESCE((SELECT period FROM initiative_updates u3 WHERE u3.initiative_id=i.id ORDER BY u3.period DESC, u3.id DESC LIMIT 1),'') AS latest_period
  FROM initiatives i
  JOIN value_groups vg ON vg.id = i.value_group_id
  LEFT JOIN initiative_updates u ON u.initiative_id = i.id
  WHERE i.is_active = 1
  GROUP BY i.id`;

app.get('/api/settings', async (_, res) => {
  try { res.json(await settingsPayload()); } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/value-groups', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Value group name is required.' });
    const result = await run('INSERT INTO value_groups (name, description) VALUES (?, ?)', [name, req.body.description || '']);
    res.status(201).json(await get('SELECT * FROM value_groups WHERE id = ?', [result.id]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});
app.delete('/api/value-groups/:id', async (req, res) => {
  try {
    const linked = await get('SELECT COUNT(*) AS count FROM initiatives WHERE value_group_id = ? AND is_active = 1', [req.params.id]);
    if (linked.count > 0) return res.status(400).json({ error: 'Cannot delete. This value group is already used by active initiatives.' });
    await run('UPDATE value_groups SET is_active = 0 WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/master-data', async (req, res) => {
  try {
    const type = String(req.body.type || '').trim();
    const value = String(req.body.value || '').trim();
    if (!MASTER_TYPES.includes(type)) return res.status(400).json({ error: 'Invalid master type.' });
    if (!value) return res.status(400).json({ error: 'Master value is required.' });
    const nextOrder = await get('SELECT COALESCE(MAX(sort_order), 0) + 1 AS sort_order FROM master_data WHERE type = ?', [type]);
    const result = await run('INSERT INTO master_data (type, value, sort_order) VALUES (?, ?, ?)', [type, value, nextOrder.sort_order]);
    res.status(201).json(await get('SELECT * FROM master_data WHERE id = ?', [result.id]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});
app.delete('/api/master-data/:id', async (req, res) => {
  try { await run('UPDATE master_data SET is_active = 0 WHERE id = ?', [req.params.id]); res.json({ ok: true }); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

app.get('/api/initiatives', async (_, res) => {
  try { res.json(await all(`${initiativeSelect} ORDER BY i.name`)); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/initiatives/:id', async (req, res) => {
  try {
    const initiative = await get(`${initiativeSelect} HAVING i.id = ?`, [req.params.id]);
    if (!initiative) return res.status(404).json({ error: 'Initiative not found.' });
    res.json(initiative);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/initiatives', async (req, res) => {
  try {
    const i = req.body;
    if (!i.name || !i.value_group_id || !i.plant || !i.category || !i.owner) return res.status(400).json({ error: 'Name, value group, plant, category, and owner are required.' });
    const result = await run(`INSERT INTO initiatives
      (name,value_group_id,plant,category,owner,value_potential,target_value,status,baseline_metric,improved_metric,metric_unit,recurring,confidence,description)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      String(i.name).trim(), Number(i.value_group_id), i.plant, i.category, String(i.owner).trim(), Number(i.value_potential || 0), Number(i.target_value || i.value_potential || 0), i.status || 'Not Started',
      i.baseline_metric === '' ? null : i.baseline_metric, i.improved_metric === '' ? null : i.improved_metric, i.metric_unit || '', i.recurring || 'Recurring', i.confidence || 'High', i.description || ''
    ]);
    res.status(201).json(await get(`${initiativeSelect} HAVING i.id = ?`, [result.id]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.put('/api/initiatives/:id', async (req, res) => {
  try {
    const i = req.body;
    if (!i.name || !i.value_group_id || !i.plant || !i.category || !i.owner) return res.status(400).json({ error: 'Name, value group, plant, category, and owner are required.' });
    await run(`UPDATE initiatives SET name=?, value_group_id=?, plant=?, category=?, owner=?, value_potential=?, target_value=?, status=?, baseline_metric=?, improved_metric=?, metric_unit=?, recurring=?, confidence=?, description=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [
      String(i.name).trim(), Number(i.value_group_id), i.plant, i.category, String(i.owner).trim(), Number(i.value_potential || 0), Number(i.target_value || i.value_potential || 0), i.status || 'Not Started',
      i.baseline_metric === '' ? null : i.baseline_metric, i.improved_metric === '' ? null : i.improved_metric, i.metric_unit || '', i.recurring || 'Recurring', i.confidence || 'High', i.description || '', req.params.id
    ]);
    res.json(await get(`${initiativeSelect} HAVING i.id = ?`, [req.params.id]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.delete('/api/initiatives/:id', async (req, res) => {
  try { await run('UPDATE initiatives SET is_active = 0, updated_at=CURRENT_TIMESTAMP WHERE id = ?', [req.params.id]); res.json({ ok: true }); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

app.get('/api/updates', async (req, res) => {
  try {
    const where = req.query.initiative_id ? 'WHERE u.initiative_id = ?' : '';
    const params = req.query.initiative_id ? [req.query.initiative_id] : [];
    const rows = await all(`SELECT u.*, i.name AS initiative_name, vg.name AS value_group FROM initiative_updates u JOIN initiatives i ON i.id=u.initiative_id JOIN value_groups vg ON vg.id=i.value_group_id ${where} ORDER BY u.period DESC, i.name`, params);
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/updates', async (req, res) => {
  try {
    const u = req.body;
    if (!u.initiative_id || !u.period) return res.status(400).json({ error: 'Initiative and month are required.' });
    const initiative = await get('SELECT id FROM initiatives WHERE id = ? AND is_active = 1', [Number(u.initiative_id)]);
    if (!initiative) return res.status(404).json({ error: 'Selected initiative was not found.' });
    const progress = Math.min(100, Math.max(0, Number(u.progress || 0)));
    const valueGenerated = Number(u.value_generated || 0);
    const existing = await get('SELECT id FROM initiative_updates WHERE initiative_id = ? AND period = ?', [Number(u.initiative_id), u.period]);
    let id;
    if (existing) {
      id = existing.id;
      await run(`UPDATE initiative_updates SET progress=?, value_generated=?, remarks=?, updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [progress, valueGenerated, u.remarks || '', u.updated_by || 'PM', id]);
    } else {
      const result = await run(`INSERT INTO initiative_updates (initiative_id,period,progress,value_generated,remarks,updated_by) VALUES (?,?,?,?,?,?)`, [Number(u.initiative_id), u.period, progress, valueGenerated, u.remarks || '', u.updated_by || 'PM']);
      id = result.id;
    }
    res.status(201).json(await get('SELECT * FROM initiative_updates WHERE id = ?', [id]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.put('/api/updates/:id', async (req, res) => {
  try {
    const u = req.body;
    if (!u.period) return res.status(400).json({ error: 'Month is required.' });
    const progress = Math.min(100, Math.max(0, Number(u.progress || 0)));
    await run(`UPDATE initiative_updates SET period=?, progress=?, value_generated=?, remarks=?, updated_by=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`, [u.period, progress, Number(u.value_generated || 0), u.remarks || '', u.updated_by || 'PM', req.params.id]);
    res.json(await get('SELECT * FROM initiative_updates WHERE id = ?', [req.params.id]));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.delete('/api/updates/:id', async (req, res) => {
  try { await run('DELETE FROM initiative_updates WHERE id = ?', [req.params.id]); res.json({ ok: true }); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

app.get('/api/dashboard', async (_, res) => {
  try {
    const summary = await get(`SELECT ROUND(COALESCE(SUM(u.value_generated),0),1) AS total_value, ROUND(COALESCE(SUM(DISTINCT i.target_value),0),1) AS target_value, COUNT(DISTINCT i.id) AS active_initiatives, ROUND(COALESCE(AVG(latest.progress),0),0) AS avg_progress FROM initiatives i LEFT JOIN initiative_updates u ON u.initiative_id=i.id LEFT JOIN (SELECT initiative_id, progress FROM initiative_updates WHERE (initiative_id, period) IN (SELECT initiative_id, MAX(period) FROM initiative_updates GROUP BY initiative_id)) latest ON latest.initiative_id=i.id WHERE i.is_active=1`);
    const monthly = await all(`SELECT period AS month, ROUND(SUM(value_generated),1) AS value FROM initiative_updates GROUP BY period ORDER BY period`);
    const valueSplit = await all(`SELECT i.category, ROUND(SUM(u.value_generated),1) AS value FROM initiatives i LEFT JOIN initiative_updates u ON u.initiative_id=i.id WHERE i.is_active=1 GROUP BY i.category ORDER BY value DESC`);
    const byPlant = await all(`SELECT i.plant, ROUND(SUM(u.value_generated),1) AS value FROM initiatives i LEFT JOIN initiative_updates u ON u.initiative_id=i.id WHERE i.is_active=1 GROUP BY i.plant ORDER BY value DESC`);
    const byValueGroup = await all(`SELECT vg.name AS value_group, ROUND(SUM(u.value_generated),1) AS value FROM initiatives i JOIN value_groups vg ON vg.id=i.value_group_id LEFT JOIN initiative_updates u ON u.initiative_id=i.id WHERE i.is_active=1 GROUP BY vg.name ORDER BY value DESC`);
    const initiatives = await all(`${initiativeSelect} ORDER BY value_delivered DESC`);
    const risks = await all('SELECT * FROM risks ORDER BY amount_at_risk DESC');
    const milestones = await all('SELECT * FROM milestones ORDER BY planned_date ASC');
    const totalValue = summary?.total_value || 0;
    const targetValue = summary?.target_value || 0;
    const achievement = targetValue ? Math.round((totalValue / targetValue) * 100) : 0;
    const last3 = monthly.slice(-3);
    const runRate = last3.length ? +(last3.reduce((a,b)=>a+Number(b.value||0),0)/last3.length).toFixed(1) : 0;
    res.json({ summary: { ...summary, total_value: totalValue, target_value: targetValue, achievement, run_rate: runRate }, monthly, valueSplit, byPlant, byValueGroup, initiatives, risks, milestones });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

ensureSchema().then(() => app.listen(PORT, () => console.log(`RefEnEx API running on http://localhost:${PORT}`))).catch(err => { console.error('Failed to initialize SQLite schema:', err); process.exit(1); });
