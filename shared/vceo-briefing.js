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

export function buildReply(query, snapshot) {
  const q = query.toLowerCase();
  const metrics = snapshot.kpis.length
    ? snapshot.kpis.slice(0,4).map(k => `${k.label}: ${k.value}`).join(' · ')
    : 'The dashboard metrics have not loaded into this view yet.';
  const attention = snapshot.attention.length
    ? snapshot.attention.join(', ')
    : snapshot.hasDashboard ? 'no priorities are flagged in this snapshot' : 'a dashboard snapshot is unavailable';
  const team = snapshot.team.length
    ? snapshot.team.map(t => `${t.value} ${t.label.toLowerCase()}`).join(' · ')
    : 'team figures are not shown in the current snapshot';

  if (/team|employee|hire|staff|people|invite|role|permission|department|designation|payroll|attendance/.test(q)) {
    return {
      text: `Team · ${team}. Review roles and permissions before assigning work.`,
      actions: [
        {label: 'Open team roster', path: '/distributor/team?view=employees'},
        {label: 'Add an employee', path: '/distributor/team?view=add'},
        {label: 'Roles & permissions', path: '/distributor/team?view=permissions'},
        {label: 'Invitations', path: '/distributor/team?view=invitations'}
      ]
    };
  }
  if (/attention|urgent|priorit(?:y|ies)|now|today|exception|overdue|risk/.test(q)) {
    return {
      text: `Today’s priorities · ${attention}.`,
      actions: [
        {label: 'Reports & attention', path: '/distributor/reports'},
        {label: 'Invoices & money', path: '/distributor/accounts'},
        {label: 'Available stock', path: '/distributor/inventory'},
        {label: 'Tasks', path: '/distributor/tasks'}
      ]
    };
  }
  if (/sale|quotation|quote|lead|crm|customer|enquir|follow|order|pipeline|revenue/.test(q)) {
    return {
      text: `${metrics}. Start with the oldest follow-up, then review open quotations.`,
      actions: [
        {label: 'Customers', path: '/distributor/customers'},
        {label: 'Follow-ups', path: '/distributor/crm'},
        {label: 'New enquiries', path: '/distributor/leads'},
        {label: 'Quotations', path: '/distributor/quotations'},
        {label: 'Orders', path: '/distributor/orders'}
      ]
    };
  }
  if (/money|cash|invoice|payment|collect|finance|outstanding|receipt|profit|receivable|due|bill/.test(q)) {
    return {
      text: `${metrics}. Check overdue invoices and match receipts before reviewing supplier bills.`,
      actions: [
        {label: 'Invoices & money to collect', path: '/distributor/accounts'},
        {label: 'Supplier bills', path: '/distributor/payables'},
        {label: 'Business reports', path: '/distributor/reports'}
      ]
    };
  }
  if (/stock|inventory|product|purchase|supplier|procure|warehouse|service|project|install|task|operation/.test(q)) {
    return {
      text: `Dashboard flags · ${attention}. Check stock and purchase orders against upcoming installations.`,
      actions: [
        {label: 'Available stock', path: '/distributor/inventory'},
        {label: 'Purchases', path: '/distributor/procurement'},
        {label: 'Tasks', path: '/distributor/tasks'},
        {label: 'Projects', path: '/distributor/projects'},
        {label: 'Service requests', path: '/distributor/service'}
      ]
    };
  }
  if (/growth|market|brand|website|profile|plan|subscription|scale|boost|expand/.test(q)) {
    return {
      text: 'Review your public profile, service areas and active offers.',
      actions: [
        {label: 'Public profile', path: '/distributor/public-profile'},
        {label: 'Brand identity', path: '/distributor/branding'},
        {label: 'Products & items', path: '/distributor/catalogue'},
        {label: 'Plan & access', path: '/distributor/subscription'},
        {label: 'Own the Automation', path: '/distributor/white-label'}
      ]
    };
  }
  if (/report|kpi|performance|number|overview|summary|brief|board|business at a glance|status/.test(q)) {
    return {
      text: `${metrics}. Priorities · ${attention}. Team · ${team}.`,
      actions: [
        {label: 'Business performance', path: '/distributor/reports'},
        {label: 'Team management', path: '/distributor/team?view=overview'},
        {label: 'Invoices & money', path: '/distributor/accounts'},
        {label: 'Orders', path: '/distributor/orders'}
      ]
    };
  }
  return {
    text: `Here’s your dashboard summary. ${metrics}.`,
    actions: [
      {label: 'Open dashboard', path: '/distributor/dashboard'},
      {label: 'Team management', path: '/distributor/team?view=overview'},
      {label: 'Invoices & money', path: '/distributor/accounts'},
      {label: 'Reports', path: '/distributor/reports'}
    ]
  };
}
