import { createHash } from 'node:crypto';
import * as c from '../../operations/core.js';
import { companyPermissions } from '../../permissions.js';

export async function installationState(db, ctx, p) {
  const control = (
    await db.query('SELECT * FROM project_installation_controls WHERE project_id=$1 AND company_id=$2', [
      p.id,
      ctx.companyId
    ])
  ).rows[0];
  if (!control)
    throw c.fail('Installation controls are missing. Contact the owner before recording readiness.');
  const survey =
    (
      await db.query(
        'SELECT id,assessed_on,roof_type,usable_area,shading,roof_condition,electrical_notes FROM site_surveys WHERE company_id=$1 AND project_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1',
        [ctx.companyId, p.id]
      )
    ).rows[0] || null;
  const checks = (
      await db.query(
        'SELECT * FROM installation_checks WHERE company_id=$1 AND project_id=$2 ORDER BY category,code',
        [ctx.companyId, p.id]
      )
    ).rows,
    crew = [];
  for (const m of (
    await db.query(
      "SELECT m.user_id,m.role_id,u.display_name FROM project_assignments a JOIN company_memberships m ON m.company_id=a.company_id AND m.user_id=a.user_id JOIN users u ON u.id=m.user_id WHERE a.company_id=$1 AND a.project_id=$2 AND m.status='active' AND u.status='active' ORDER BY m.user_id",
      [ctx.companyId, p.id]
    )
  ).rows) {
    const grants = await companyPermissions(db, m.role_id, ctx.companyId, m.user_id);
    if (grants.includes('projects.progress')) crew.push({ id: m.user_id, name: m.display_name });
  }
  const materials = (
    await db.query(
      `SELECT m.*,i.name,i.sku,i.unit,i.warehouse,
 coalesce((SELECT sum(r.remaining_milli) FROM inventory_reservations r WHERE r.company_id=m.company_id AND r.item_id=m.item_id AND (r.project_id=m.project_id OR (r.project_id IS NULL AND r.order_id=$3))),0)::text AS reserved,
 coalesce((SELECT -sum(x.on_hand_delta) FROM project_stock_movements x WHERE x.company_id=m.company_id AND x.item_id=m.item_id AND x.resolved_project_id=m.project_id AND x.kind IN ('consume','project_return','customer_return')),0)::text AS consumed
 FROM project_materials m JOIN inventory_items i ON i.id=m.item_id AND i.company_id=m.company_id WHERE m.company_id=$1 AND m.project_id=$2 AND m.active ORDER BY m.id`,
      [ctx.companyId, p.id, p.order_id]
    )
  ).rows;
  for (const m of materials) {
    m.covered = BigInt(m.reserved) + BigInt(m.consumed) >= BigInt(m.required_milli);
    m.issued = BigInt(m.consumed) >= BigInt(m.required_milli);
  }
  const resolved = (x) => ['pass', 'not_applicable'].includes(x.outcome) && Boolean(x.evidence_reference),
    pending = checks.filter(
      (x) => x.required && ['safety', 'technical'].includes(x.category) && !resolved(x)
    );
  const surveyReady = Boolean(survey && control.reviewed_survey_id === survey.id && control.survey_reference),
    scheduleReady = Boolean(
      control.window_start && control.window_end && control.schedule_reference && crew.length
    ),
    materialsReady =
      control.materials_mode === 'stock'
        ? materials.length > 0 && materials.every((m) => m.covered)
        : ['external', 'none'].includes(control.materials_mode) && Boolean(control.materials_reference),
    ready = surveyReady && scheduleReady && materialsReady && !pending.length;
  const basis = {
    survey: survey?.id,
    reviewed: control.reviewed_survey_id,
    surveyReference: control.survey_reference,
    window: [control.window_start, control.window_end, control.schedule_reference],
    crew: crew.map((m) => m.id),
    materialsMode: control.materials_mode,
    materialsReference: control.materials_reference,
    materials: materials.map((m) => ({
      id: m.id,
      required: m.required_milli,
      covered: String(BigInt(m.reserved) + BigInt(m.consumed)),
      reference: m.reference
    })),
    checks: checks
      .filter((x) => ['safety', 'technical'].includes(x.category))
      .map((x) => ({
        id: x.id,
        required: x.required,
        outcome: x.outcome,
        evidence: x.evidence_reference,
        notes: x.notes,
        actor: x.recorded_by
      }))
  };
  let approverValid = false;
  if (control.approved_by) {
    const m = (
      await db.query(
        "SELECT m.role_id FROM company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=$1 AND m.user_id=$2 AND m.status='active' AND u.status='active'",
        [ctx.companyId, control.approved_by]
      )
    ).rows[0];
    approverValid = Boolean(
      m &&
        (await companyPermissions(db, m.role_id, ctx.companyId, control.approved_by)).includes(
          'projects.manage'
        )
    );
  }
  const fingerprint = createHash('sha256').update(JSON.stringify(basis)).digest('hex');
  const reservations = (
    await db.query(
      'SELECT r.id,r.item_id,r.remaining_milli,r.consumed_milli,i.name,i.unit FROM inventory_reservations r JOIN inventory_items i ON i.id=r.item_id AND i.company_id=r.company_id WHERE r.company_id=$1 AND (r.project_id=$2 OR (r.project_id IS NULL AND r.order_id=$3)) ORDER BY r.id',
      [ctx.companyId, p.id, p.order_id]
    )
  ).rows;
  const movements = (
    await db.query(
      "SELECT m.id,m.item_id,i.name,i.unit,m.kind,m.on_hand_delta,m.source_movement_id,m.reason,m.created_at FROM project_stock_movements m JOIN inventory_items i ON i.id=m.item_id AND i.company_id=m.company_id WHERE m.company_id=$1 AND m.resolved_project_id=$2 AND m.kind IN ('consume','project_return','customer_return') ORDER BY m.created_at,m.id",
      [ctx.companyId, p.id]
    )
  ).rows;
  const utility = (
    await db.query('SELECT * FROM utility_progress WHERE company_id=$1 AND project_id=$2 ORDER BY step', [
      ctx.companyId,
      p.id
    ])
  ).rows;
  return {
    control,
    survey,
    checks,
    crew,
    materials,
    reservations,
    movements,
    utility,
    fingerprint,
    ready,
    approved: ready && approverValid && control.readiness_fingerprint === fingerprint,
    surveyReady,
    scheduleReady,
    materialsReady,
    pendingChecks: pending.map((x) => x.title),
    notice:
      'Recorded field observations and authorised reviews, not independent engineering or regulatory certification. Utility/net-metering progress is separate. A new survey, changed crew, checks or material coverage invalidates readiness approval.'
  };
}
