const VILLAGES = [
  "Mittameedapalle",
  "Vaddipalle",
  "Dommarapalle",
  "Lakshmi Nagar",
  "Bus Stand – Madanapalle Road",
  "Check Post",
  "Pathuru",
  "Chakali Street",
  "Balija Street",
  "Kummaran Gadda",
  "Masabavi Street",
  "Vidyanagar",
  "Prem Nagar",
  "Reddivaripalle",
  "Bikkavandlapalle",
  "Cheruvukindapalle",
  "Kuntalakada",
  "Upparapalle",
  "Chinnakuravapalle",
  "Burujukuravapalle",
  "Matlivaripalle",
  "Gelsamvaripalle"
];

const DEFAULT_STREETLIGHT_SURVEY = {
  "Mittameedapalle": { working: 15, not_working: 0, new_required: 0 },
  "Lakshmi Nagar": { working: 0, not_working: 0, new_required: 20 },
  "Check Post": { working: 0, not_working: 0, new_required: 5 },
  "Chakali Street": { working: 0, not_working: 0, new_required: 10 },
  "Cheruvukindapalle": { working: 0, not_working: 0, new_required: 68 },
  "Kuntalakada": { working: 0, not_working: 0, new_required: 9 },
  "Upparapalle": { working: 0, not_working: 0, new_required: 10 },
  "Chinnakuravapalle": { working: 4, not_working: 0, new_required: 10 },
  "Burujukuravapalle": { working: 5, not_working: 0, new_required: 10 },
  "Matlivaripalle": { working: 3, not_working: 0, new_required: 5 },
  "Gelsamvaripalle": { working: 0, not_working: 0, new_required: 9 }
};

const DEFAULT_SCHEMES = [
  { name: "NTR Bharosa Pension", short_desc: "Pension categories & eligibility", portal_url: "https://sspensions.ap.gov.in/SSP/Home/About", icon: "♿", color_theme: "pension", show_on_portal: 1, display_order: 1 },
  { name: "Thalliki Vandanam", short_desc: "Education benefit verification", portal_url: "https://gsws-nbm.ap.gov.in/NBM/#!/Login", icon: "🎓", color_theme: "education", show_on_portal: 1, display_order: 2 },
  { name: "Annadata Sukhibhava", short_desc: "Farmer scheme portal", portal_url: "https://annadathasukhibhava.ap.gov.in/", icon: "🌾", color_theme: "farmer", show_on_portal: 1, display_order: 3 },
  { name: "Stree Shakti", short_desc: "APSRTC & women support details", portal_url: "https://www.apsrtc.ap.gov.in/coverage.php", icon: "🚌", color_theme: "women", show_on_portal: 1, display_order: 4 },
  { name: "Zero Poverty – P4", short_desc: "Family support initiative", portal_url: "https://zeropovertyp4.ap.gov.in/", icon: "🤝", color_theme: "p4", show_on_portal: 1, display_order: 5 },
  { name: "GSWS / NBM Portal", short_desc: "Official beneficiary services", portal_url: "https://gsws-nbm.ap.gov.in/NBM/#!/Login", icon: "🏛️", color_theme: "gsws", show_on_portal: 1, display_order: 6 },
  { name: "Deepam 2.0", short_desc: "LPG cylinder subsidy benefit", portal_url: "https://gsws-nbm.ap.gov.in/NBM/#!/Login", icon: "🔥", color_theme: "farmer", show_on_portal: 0, display_order: 7 },
  { name: "NTR Vaidya Seva", short_desc: "Health coverage & medical care", portal_url: "https://gsws-nbm.ap.gov.in/NBM/#!/Login", icon: "🏥", color_theme: "p4", show_on_portal: 0, display_order: 8 },
  { name: "PMAY Housing", short_desc: "Rural housing programme", portal_url: "https://gsws-nbm.ap.gov.in/NBM/#!/Login", icon: "🏠", color_theme: "pension", show_on_portal: 0, display_order: 9 },
  { name: "Scholarships & Fee Reimbursement", short_desc: "Student higher-education support", portal_url: "https://gsws-nbm.ap.gov.in/NBM/#!/Login", icon: "📚", color_theme: "education", show_on_portal: 0, display_order: 10 },
  { name: "Ration Card Services", short_desc: "Household card requests & e-KYC", portal_url: "https://gsws-nbm.ap.gov.in/NBM/#!/Login", icon: "🪪", color_theme: "gsws", show_on_portal: 0, display_order: 11 },
  { name: "PM-KISAN", short_desc: "Central farmer income support", portal_url: "https://pmkisan.gov.in/", icon: "🌱", color_theme: "farmer", show_on_portal: 0, display_order: 12 },
  { name: "Other", short_desc: "Other state or central schemes", portal_url: "", icon: "📋", color_theme: "gsws", show_on_portal: 0, display_order: 99 }
];

const DEFAULT_SITE_SETTINGS = {
  panchayat_name: "Peddamandyam",
  panchayat_subtitle: "GRAM PANCHAYAT",
  district_tag: "PEDDAMANDYAM GRAM PANCHAYAT • ANNAMAYYA DISTRICT",
  citizen_hero_title: "Peddamandyam Gram Panchayat Citizen Services",
  citizen_hero_desc: "Submit village grievances online without logging in, track complaint resolution in real time, and access Andhra Pradesh welfare portals.",
  dashboard_hero_title: "Peddamandyam Village Dashboard",
  dashboard_hero_desc: "One secure platform to manage village records, public complaints, street lights, borewell motors, and AP welfare services across 22 villages.",
  announcement_banner: "",
  privacy_notice: "Aadhaar numbers, voter information, phone numbers and school-student records are sensitive. Full 12-digit Aadhaar numbers are automatically blocked. Portal issues, roads/drainage estimations, scheme changes, and user-data updates are restricted to Super Admin.",
  footer_title: "✦ PEDDAMANDYAM GRAM PANCHAYAT ✦",
  footer_sub: "22 Villages • Citizen Services • Welfare Tracking • Village Development"
};

const MODULES = [
  { id: "people", icon: "👥", title: "Voter & resident records", desc: "Resident & user data directory (Normal users can add; Super Admin updates)", restricted: false, updateRestrictedToSuperAdmin: true, statusField: null },
  { id: "complaints", icon: "📋", title: "Complaints & status", desc: "Register, assign and track grievances", restricted: false, statusField: "Status" },
  { id: "lights", icon: "💡", title: "Street lights", desc: "Locations, faults and repair status", restricted: false, statusField: "Condition" },
  { id: "schemes", icon: "🏛️", title: "Government schemes", desc: "Scheme-wise eligibility & applications", restricted: false, statusField: "Application status" },
  { id: "pensions", icon: "🧓", title: "Pensions – NTR Bharosa", desc: "Pension category, verification & status", restricted: false, statusField: "Current status" },
  { id: "education", icon: "🎓", title: "Education benefits", desc: "Thalliki Vandanam & student assistance", restricted: false, statusField: "Verification status" },
  { id: "farmers", icon: "🌾", title: "Farmer benefits", desc: "Annadata Sukhibhava & agriculture support", restricted: false, statusField: "Installment / application status" },
  { id: "women", icon: "👩", title: "Women welfare", desc: "Stree Shakti, SHGs & support services", restricted: false, statusField: "Request status" },
  { id: "housing", icon: "🏠", title: "Housing beneficiaries", desc: "Housing applications & progress", restricted: false, statusField: "Application status" },
  { id: "health", icon: "🏥", title: "Health assistance", desc: "Health coverage & medical assistance", restricted: false, statusField: "Request status" },
  { id: "ration", icon: "🪪", title: "Ration & household cards", desc: "Card service requests & corrections", restricted: false, statusField: "Request status" },
  { id: "p4", icon: "🤝", title: "P4 / vulnerable families", desc: "Family needs, mentoring & support", restricted: false, statusField: "Progress status" },
  { id: "motors", icon: "🚰", title: "Borewell motors", desc: "Motor details, faults and maintenance", restricted: false, statusField: "Motor condition" },
  { id: "students", icon: "📚", title: "School students", desc: "Restricted school and student records", restricted: true, statusField: null },
  { id: "portal_issues", icon: "🛠️", title: "Portal & system issues", desc: "Super Admin only — portal bugs, access & technical tickets", superAdminOnly: true, statusField: "Status" }
];

const SUPER_ADMIN_COMPLAINT_CATEGORIES = [
  "Portal Issue (Super Admin)",
  "Roads & Drainage Estimation Issue (Super Admin)"
];

const FIELDS = {
  people: [
    ["Resident / voter name", "text", null, true],
    ["House number", "text"],
    ["Contact number (restricted)", "tel"],
    ["Voter roll reference (optional)", "text"],
    ["Aadhaar last 4 digits only (optional)", "text"]
  ],
  complaints: [
    ["Complainant name", "text", null, true],
    ["Contact number", "tel"],
    ["Complaint category", "select", "Road / drainage / water / sanitation / streetlight / other / Portal Issue (Super Admin) / Roads & Drainage Estimation Issue (Super Admin)"],
    ["Complaint details", "textarea", null, true],
    ["Status", "select", "Pending / In Progress / Resolved"],
    ["Assigned officer", "text"]
  ],
  lights: [
    ["Street / location", "text", null, true],
    ["Light reference / pole ID", "text"],
    ["Condition", "select", "Working / Not working / Repair required / New installation"],
    ["Last maintenance date", "date"],
    ["Remarks", "textarea"]
  ],
  schemes: [
    ["Scheme name", "select", "NTR Bharosa Pension / Thalliki Vandanam / Annadata Sukhibhava / Deepam 2.0 / Stree Shakti / NTR Vaidya Seva / PMAY Housing / Scholarships & Fee Reimbursement / Ration Card Services / Zero Poverty – P4 / PM-KISAN / Other", true],
    ["Beneficiary name or internal ID", "text", null, true],
    ["Eligibility checked", "select", "Not checked / Preliminary eligible / Documents pending / Refer to Secretariat / Not eligible"],
    ["Scheme status (verify latest GO)", "select", "Active – verified / Awaiting verification / Application window closed / Not currently accepting applications"],
    ["Application status", "select", "Not applied / Applied / Pending / Approved / Rejected / Benefit received / Grievance raised"],
    ["Remarks", "textarea"]
  ],
  motors: [
    ["Location / borewell name", "text", null, true],
    ["Motor capacity (HP)", "text"],
    ["Motor condition", "select", "Working / Not working / Under repair"],
    ["Last service date", "date"],
    ["Assigned caretaker", "text"],
    ["Remarks", "textarea"]
  ],
  students: [
    ["Student name / school ID", "text", null, true],
    ["School name", "text"],
    ["Class / grade", "text"],
    ["Parent / guardian contact", "tel"],
    ["Attendance / support notes", "textarea"]
  ],
  pensions: [
    ["Beneficiary name / internal ID", "text", null, true],
    ["Pension category", "select", "Old age / Widow / Disability / Single woman / Weavers / Fishermen / Toddy tapper / Transgender / Dappu artist / ART / CKDU / Traditional cobbler / Other"],
    ["Eligibility verification", "select", "Not checked / Documents pending / Preliminary eligible / Refer to Secretariat / Not eligible"],
    ["Application / pension ID (restricted)", "text"],
    ["Current status", "select", "Not applied / Submitted / Under verification / Sanctioned / Payment issue / Rejected"],
    ["Last verification date", "date"],
    ["Remarks", "textarea"]
  ],
  education: [
    ["Mother / guardian internal ID", "text", null, true],
    ["Student count", "number"],
    ["School / college", "text"],
    ["Academic year", "text"],
    ["Scheme", "select", "Thalliki Vandanam / Scholarship / Fee reimbursement / Other"],
    ["Verification status", "select", "Pending / Verified / Query raised / Forwarded / Approved / Rejected"],
    ["Remarks", "textarea"]
  ],
  farmers: [
    ["Farmer name / internal ID", "text", null, true],
    ["Land / e-Crop reference (restricted)", "text"],
    ["Scheme", "select", "Annadata Sukhibhava / PM-KISAN / Crop insurance / Input subsidy / Other"],
    ["Crop / season", "text"],
    ["Eligibility status", "select", "Not checked / Pending / Preliminary eligible / Not eligible"],
    ["Installment / application status", "select", "Not applied / Applied / Pending / Credited / Issue reported"],
    ["Remarks", "textarea"]
  ],
  women: [
    ["Beneficiary / SHG internal ID", "text", null, true],
    ["Service category", "select", "Stree Shakti information / Deepam 2.0 LPG benefit / SHG support / Skill training / Livelihood support / Other"],
    ["Village / SHG name", "text"],
    ["Request status", "select", "New / In progress / Referred / Completed"],
    ["Contact (restricted)", "tel"],
    ["Remarks", "textarea"]
  ],
  housing: [
    ["Applicant / household ID", "text", null, true],
    ["Housing programme", "select", "PMAY-Gramin / State housing programme / Repair assistance / Other"],
    ["House status", "select", "No house / Kutcha / Sanctioned / Under construction / Completed / Verification needed"],
    ["Application status", "select", "Not applied / Applied / Pending / Approved / Rejected"],
    ["Site / house reference", "text"],
    ["Remarks", "textarea"]
  ],
  health: [
    ["Resident / household ID", "text", null, true],
    ["Assistance type", "select", "NTR Vaidya Seva / Medical aid / Disability support / Health camp / Other"],
    ["Hospital / health centre", "text"],
    ["Request status", "select", "New / Documents pending / Referred / In treatment / Completed"],
    ["Follow-up date", "date"],
    ["Remarks (avoid diagnosis details)", "textarea"]
  ],
  ration: [
    ["Household internal ID", "text", null, true],
    ["Service request", "select", "New ration card / Member addition / Member deletion / Address correction / e-KYC assistance / Other"],
    ["Application reference", "text"],
    ["Request status", "select", "New / Submitted / Pending / Completed / Rejected"],
    ["Follow-up date", "date"],
    ["Remarks", "textarea"]
  ],
  p4: [
    ["Household internal ID", "text", null, true],
    ["Priority need", "select", "Income / Education / Health / Housing / Drinking water / Sanitation / Skill training / Livelihood / Other"],
    ["Support / mentor assigned", "text"],
    ["Support plan", "textarea"],
    ["Progress status", "select", "Identified / Assessment pending / Support planned / In progress / Completed"],
    ["Next review date", "date"]
  ],
  portal_issues: [
    ["Issue title", "text", null, true],
    ["Issue area", "select", "Login / Role Access / Village Data / Schemes / Roads & Drainage / UI Bug / Database / Other"],
    ["Priority", "select", "Low / Medium / High / Critical"],
    ["Reported by", "text"],
    ["Issue description", "textarea", null, true],
    ["Status", "select", "Open / Investigating / Fixed / Closed"],
    ["Resolution notes", "textarea"]
  ]
};

const MODULE_MAP = Object.fromEntries(MODULES.map((m) => [m.id, m]));
const FULL_AADHAAR_REGEX = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/;

function validateAndSanitizeRecord(moduleKey, rawData, options = {}) {
  const moduleDef = MODULE_MAP[moduleKey];
  if (!moduleDef) {
    return { error: `Unknown module: ${moduleKey}` };
  }

  const schemaFields = FIELDS[moduleKey];
  const dynamicSchemeNames = options.dynamicSchemeNames || null;
  const userRole = options.userRole || "staff";
  const clean = {};

  for (const fieldDef of schemaFields) {
    const [label, type, optionsStr, required] = fieldDef;
    const rawVal = rawData && rawData[label] !== undefined && rawData[label] !== null
      ? String(rawData[label]).trim()
      : "";

    if (required && !rawVal) {
      return { error: `"${label}" is required.` };
    }

    if (label.toLowerCase().includes("aadhaar") && rawVal) {
      if (!/^\d{4}$/.test(rawVal)) {
        return { error: "Only the last 4 digits of Aadhaar are permitted (do not store full 12-digit Aadhaar numbers)." };
      }
    }

    if (rawVal && FULL_AADHAAR_REGEX.test(rawVal)) {
      return { error: `Field "${label}" appears to contain a 12-digit Aadhaar number. Do not store full Aadhaar numbers.` };
    }

    if (type === "select" && optionsStr && rawVal) {
      let allowed = optionsStr.split(" / ");
      if (moduleKey === "schemes" && label === "Scheme name" && Array.isArray(dynamicSchemeNames) && dynamicSchemeNames.length) {
        allowed = Array.from(new Set([...allowed, ...dynamicSchemeNames]));
      }
      if (!allowed.includes(rawVal)) {
        return { error: `Invalid option "${rawVal}" for "${label}".` };
      }
      if (
        moduleKey === "complaints" &&
        label === "Complaint category" &&
        SUPER_ADMIN_COMPLAINT_CATEGORIES.includes(rawVal) &&
        userRole !== "super_admin"
      ) {
        return { error: "Selected complaint category is restricted to Super Admin." };
      }
    }

    clean[label] = rawVal;
  }

  const primaryFieldLabel = schemaFields[0][0];
  const primaryLabel = (clean[primaryFieldLabel] || "").slice(0, 255);
  const status = moduleDef.statusField ? (clean[moduleDef.statusField] || "").slice(0, 100) : "";

  const isSuperAdminOnly =
    Boolean(moduleDef.superAdminOnly) ||
    (moduleKey === "complaints" && SUPER_ADMIN_COMPLAINT_CATEGORIES.includes(clean["Complaint category"])) ||
    Boolean(options.superAdminOnly && userRole === "super_admin");

  return { data: clean, primaryLabel, status, isSuperAdminOnly };
}

function canAccessModule(role, moduleKey) {
  const mod = MODULE_MAP[moduleKey];
  if (!mod) return false;
  if (mod.superAdminOnly) return role === "super_admin";
  if (mod.restricted) return role === "super_admin" || role === "admin" || role === "secretary";
  return true;
}

module.exports = {
  VILLAGES,
  DEFAULT_STREETLIGHT_SURVEY,
  DEFAULT_SCHEMES,
  DEFAULT_SITE_SETTINGS,
  MODULES,
  FIELDS,
  MODULE_MAP,
  SUPER_ADMIN_COMPLAINT_CATEGORIES,
  validateAndSanitizeRecord,
  canAccessModule
};
