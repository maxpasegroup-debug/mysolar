export function dashboardSnapshot(data, money) {
  const kpis = (data.cards || []).map(card => ({
    kind: card.kind, label: card.label, value: card.money ? money(card.value) : card.value
  }));
  const team = data.boss?.team;
  return {
    kpis, hasDashboard: true, groups:data.priorities || [], outstanding:data.outstanding,
    events:data.events || [], sales:data.boss?.sales, activeQuotations:data.boss?.activeQuotations,
    team: team ? [{value: team.activeEmployees, label: 'Active employees'},
      ...(team.overdueTasks == null ? [] : [{value: team.overdueTasks, label: 'Overdue tasks'}])] : [],
    attention: (data.priorities || []).filter(group => group.items?.length).map(group => group.title)
  };
}
