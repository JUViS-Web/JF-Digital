/* JUVIS – zentrale Rollen- und Berechtigungsdefinition
 * Diese Datei definiert die Berechtigungen im Frontend.
 * Verbindliche Zugriffskontrolle muss zusätzlich durch Supabase-RLS
 * und serverseitige Funktionen umgesetzt werden.
 */
(() => {
  "use strict";

  const ROLE = Object.freeze({
    ADMIN: "admin",
    JF_WART: "jf_wart",
    JF_STELLVERTRETER: "jf_stellvertreter",
    BETREUER: "betreuer",
    JUGENDSPRECHER: "jugendsprecher",
    STV_JUGENDSPRECHER: "stv_jugendsprecher",
    MITGLIED: "member",
    ERZIEHUNGSBERECHTIGTE: "erziehungsberechtigte",
    SONSTIGE_FUNKTION: "sonstige_funktion"
  });

  const freezePermissions = (permissions) => Object.freeze(permissions);

  // Die beiden Leitungsrollen erhalten dieselben organisatorischen Rechte.
  // Technische Systemverwaltung und Administratorverwaltung bleiben ausgeschlossen.
  const PERMISSION_GROUPS = Object.freeze({
    LEITUNG: freezePermissions([
      "members.view_list",
      "members.view_profiles",
      "members.create",
      "members.update",
      "members.deactivate",
      "members.view_former",
      "members.reactivate",
      "members.export",
      "members.status.manage",
      "members.consent.manage",
      "members.export_pdf",

      "users.create_accounts",
      "users.assign_roles",

      "services.view",
      "services.create",
      "services.update",
      "services.delete",
      "services.cancel",
      "services.manage_content",

      "attendance.view_all",
      "attendance.create",
      "attendance.update",
      "attendance.delete",
      "attendance.view_statistics",
      "attendance.export",

      "lockers.view",
      "lockers.create",
      "lockers.update",
      "lockers.close",
      "lockers.delete",
      "lockers.view_evidence",

      "messages.receive",
      "messages.send_members",
      "messages.send_guardians",
      "messages.send_groups",
      "messages.edit",
      "messages.delete",
      "push.receive",
      "push.send_members",
      "push.send_guardians",
      "push.send_groups",

      "documents.view",
      "documents.download",
      "documents.upload",
      "documents.update",
      "documents.delete",
      "documents.manage_folders",

      "events.view",
      "events.create",
      "events.update",
      "events.delete",
      "events.manage_participants",
      "events.view_registrations",
      "events.organize",

      "polls.view",
      "polls.create",
      "polls.update",
      "polls.delete",
      "polls.view_results",
      "polls.manage",

      "clothing.view",
      "clothing.assign",
      "clothing.update",
      "clothing.return",
      "equipment.manage",
      "equipment.view_stock",
      "equipment.report_defects",

      "youth_rep.manage",
      "youth_rep.meetings",
      "youth_rep.agenda",
      "youth_rep.minutes",
      "youth_rep.publish_minutes",
      "youth_rep.manage_suggestions",
      "youth_rep.submit_requests",
      "youth_rep.manage_requests",
      "youth_rep.send_messages",

      "guardians.manage_information",
      "reports.view",
      "pager.create",
      "pager.respond"
    ]),

    BETREUER: freezePermissions([
      "members.view_list",
      "members.view_profiles",

      "services.view",
      "services.update",

      "attendance.view_all",
      "attendance.create",
      "attendance.update",

      "lockers.view",
      "lockers.create",
      "lockers.update",
      "lockers.view_evidence",

      "messages.receive",
      "messages.send_members",

      "push.receive",

      "documents.view",
      "documents.download",
      "documents.upload",

      "events.view",
      "events.manage_participants",
      "events.view_registrations",
      "events.organize",

      "polls.view",
      "polls.create",

      "clothing.view",
      "clothing.assign",
      "clothing.update",
      "clothing.return",
      "equipment.manage",
      "equipment.view_stock",
      "equipment.report_defects",
      "pager.respond"
    ]),

    // Jugendsprecher und Stellvertreter haben dieselben Rechte.
    JUGENDSPRECHER: freezePermissions([
      "members.view_list",
      "members.view_profiles",

      "services.view",

      "attendance.view_all",
      "attendance.create",
      "attendance.correction_request",

      "messages.receive",
      "messages.send_members",

      "push.receive",
      "push.send_members",

      "events.view",
      "events.create",
      "events.update",
      "events.organize",

      "polls.view",
      "polls.create",
      "polls.update",
      "polls.view_results",

      "documents.view",
      "documents.download",
      "documents.upload",

      "youth_rep.manage",
      "youth_rep.meetings",
      "youth_rep.agenda",
      "youth_rep.minutes",
      "youth_rep.publish_minutes",
      "youth_rep.manage_suggestions",
      "youth_rep.submit_requests",
      "youth_rep.manage_requests",
      "youth_rep.send_messages",
      "pager.respond"
    ]),

    MITGLIED: freezePermissions([
      "profile.view_own",
      "profile.update_own_personal_data",

      "services.view",
      "services.register_own",
      "services.unregister_own",

      "events.view",
      "events.register_own",
      "events.unregister_own",

      "messages.receive",
      "push.receive",

      "documents.view_shared",
      "documents.download_shared",

      "polls.view",
      "polls.vote",

      "lockers.view_own",
      "pager.respond"
    ]),

    ERZIEHUNGSBERECHTIGTE: freezePermissions([
      "profile.view_own",
      "profile.update_own_contact",

      "children.view_assigned",
      "children.services.view",
      "children.services.register",
      "children.services.unregister",
      "children.events.view",
      "children.events.register",
      "children.events.unregister",
      "children.absence.report",

      "messages.receive",
      "push.receive",

      "documents.view_released",
      "documents.download_released",
      "pager.respond"
    ])
  });

  const ROLE_PERMISSIONS = Object.freeze({
    [ROLE.ADMIN]: freezePermissions(["*"]),
    [ROLE.JF_WART]: freezePermissions([
      ...PERMISSION_GROUPS.LEITUNG,
      "attendance.correction_approve"
    ]),
    [ROLE.JF_STELLVERTRETER]: PERMISSION_GROUPS.LEITUNG,
    [ROLE.BETREUER]: PERMISSION_GROUPS.BETREUER,
    [ROLE.JUGENDSPRECHER]: PERMISSION_GROUPS.JUGENDSPRECHER,
    [ROLE.STV_JUGENDSPRECHER]: PERMISSION_GROUPS.JUGENDSPRECHER,
    [ROLE.MITGLIED]: PERMISSION_GROUPS.MITGLIED,
    [ROLE.ERZIEHUNGSBERECHTIGTE]: PERMISSION_GROUPS.ERZIEHUNGSBERECHTIGTE,
    // Sonstige Funktion erbt zunächst ausschließlich die Mitgliederrechte.
    [ROLE.SONSTIGE_FUNKTION]: PERMISSION_GROUPS.MITGLIED
  });

  let permissionOverrides = [];

  function setOverrides(rows) {
    permissionOverrides = Array.isArray(rows) ? rows.filter(row =>
      row && typeof row.role === "string" &&
      typeof row.permission_key === "string" &&
      row.permission_key.startsWith("jf_digital.")
    ) : [];
  }

  function hasPermission(role, permission) {
    const permissions = ROLE_PERMISSIONS[role];
    if (!permissions || typeof permission !== "string") return false;
    if (permissions.includes("*")) return true;

    const parts = permission.split(".");
    const moduleKey = parts[0];
    const operation = parts.slice(1).join(".").toLowerCase();
    const isSystemAdministration = moduleKey === "system";
    const isRead = /(^|\.)(view|receive|download|register|unregister|vote|respond|correction_request)(_|$|\.)/.test(operation);
    const isManage = /(^|\.)(manage|organize|assign|publish)(_|$|\.)/.test(operation);
    const isEdit = /(^|\.)(create|update|delete|deactivate|reactivate|close|upload|return|cancel|send|edit)(_|$|\.)/.test(operation);
    const action = isSystemAdministration ? "administrieren" : isManage ? "verwalten" : isEdit ? "bearbeiten" : isRead ? "lesen" : null;
    const configured = permissionOverrides.some(row =>
      row.role === role && row.permission_key.startsWith("jf_digital." + moduleKey + ".")
    );
    if (configured) {
      const hasModuleVisibility = permissionOverrides.some(row => row.role === role &&
        row.permission_key === "jf_digital." + moduleKey + ".sehen" && row.enabled === true);
      const adminAllowed = permissionOverrides.some(row => row.role === role &&
        row.permission_key === "jf_digital." + moduleKey + ".administrieren" && row.enabled === true);
      const actionAllowed = action
        ? permissionOverrides.some(row => row.role === role &&
            row.permission_key === "jf_digital." + moduleKey + "." + action && row.enabled === true)
        : true;
      return adminAllowed || (hasModuleVisibility && actionAllowed);
    }
    return permissions.includes(permission);
  }

  function canManageUsers(role) {
    return (
      hasPermission(role, "users.create_accounts") &&
      hasPermission(role, "users.assign_roles")
    );
  }

  // Korrekturanträge dürfen ausdrücklich nur Administrator oder JF-Wart freigeben.
  // Der stellvertretende JF-Wart darf Anwesenheiten direkt bearbeiten,
  // aber nicht die gesonderte Freigabe erteilen.
  function canApproveAttendanceCorrection(role) {
    return hasPermission(role, "attendance.correction_approve");
  }

  function canEditAttendanceDirectly(role) {
    return (
      role === ROLE.ADMIN ||
      role === ROLE.JF_WART ||
      role === ROLE.JF_STELLVERTRETER ||
      role === ROLE.BETREUER
    );
  }

  function getRoleLabel(role) {
    const labels = {
      [ROLE.ADMIN]: "Administrator",
      [ROLE.JF_WART]: "Jugendfeuerwehrwart",
      [ROLE.JF_STELLVERTRETER]: "Stellvertreter Jugendfeuerwehrwart",
      [ROLE.BETREUER]: "Betreuer",
      [ROLE.JUGENDSPRECHER]: "Jugendsprecher",
      [ROLE.STV_JUGENDSPRECHER]: "Stellvertreter Jugendsprecher",
      [ROLE.MITGLIED]: "Mitglied",
      [ROLE.ERZIEHUNGSBERECHTIGTE]: "Erziehungsberechtigte",
      [ROLE.SONSTIGE_FUNKTION]: "Sonstige Funktion"
    };
    return labels[role] || "Unbekannte Rolle";
  }

  window.JUVIS_PERMISSIONS = Object.freeze({
    ROLE,
    PERMISSION_GROUPS,
    setOverrides,
    ROLE_PERMISSIONS,
    hasPermission,
    canManageUsers,
    canApproveAttendanceCorrection,
    canEditAttendanceDirectly,
    getRoleLabel
  });
})();
