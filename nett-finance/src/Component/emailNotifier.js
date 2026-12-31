// src/emailNotifier.js
import { getAssignedVerifier } from "./authConfig";

const FORMSUBMIT_BASE = "https://formsubmit.co";

// Deployed Google Apps Script Web App URL for emails & Excel attachments
export const APPS_SCRIPT_MAIL_URL =
  "https://script.google.com/macros/s/AKfycbydQqLgBJb-ymJk1ENUQXhbJwvQwUhbPVuTV8VzcGwWv3oGcXDCitl-OMtifP6bEzl5/exec";

// Replace with actual email addresses before production deploy
export const VERIFIER_EMAILS = {
  Hemant: "ahemant924@gmail.com",
  Priyanka: "pg@shiknis.com",
};

export const SANDIP_EMAIL = "Finance@nettzero.world";
export const APPROVER_EMAIL = "gautam@nettzero.world";
export const VINOD_EMAIL = "vinodtiwari@pkldpf.org";
export const RAJEEV_EMAIL = "rajeevjha@punj.in";

// Both Rajeev Ji and Vinod receive HO approval alerts after Sandip verifies
export const HO_VERIFIER_EMAILS = [RAJEEV_EMAIL, VINOD_EMAIL].filter(Boolean);

// Optional extra recipients if needed
export const EXTRA_RECIPIENTS = [];

// Live Finance Portal URL (used across all email notifications)
export const FINANCE_PORTAL_URL = "https://nettzerofinancesystem.netlify.app/";
export const SANDIP_PORTAL_URL = FINANCE_PORTAL_URL;
export const HO_PORTAL_URL = FINANCE_PORTAL_URL;
export const APPROVER_PORTAL_URL = FINANCE_PORTAL_URL;

const IMAGE_FIELD_CANDIDATES = [
  { key: "Bank Proof Image", prop: "bankProofUrl" },
  { key: "Product / Bill Image", prop: "productImageUrl" },
  { key: "Supporting Document Image", prop: "supportingImageUrl" },
  { key: "Payment Proof Image", prop: "paymentProofUrl" },
];

export function getRecipientsForRequester(requesterName, extraEmails = []) {
  const verifierName = getAssignedVerifier(requesterName);
  const verifierEmail = VERIFIER_EMAILS[verifierName];

  return [
    ...new Set(
      [verifierEmail, ...EXTRA_RECIPIENTS, ...(extraEmails || [])]
        .map((email) => String(email || "").trim())
        .filter(Boolean)
    ),
  ];
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, "'");
}

function buildPortalLink(defaultUrl = FINANCE_PORTAL_URL, summary = {}) {
  const baseUrl = summary.portalUrl || defaultUrl || FINANCE_PORTAL_URL;

  try {
    const url = new URL(baseUrl);
    if (summary.reqId) url.searchParams.set("reqId", summary.reqId);
    if (summary.recordId) url.searchParams.set("id", summary.recordId);
    return url.toString();
  } catch {
    return FINANCE_PORTAL_URL;
  }
}

function buildSandipPortalLink(summary = {}) {
  return buildPortalLink(summary.sandipUrl || SANDIP_PORTAL_URL, summary);
}

function buildHoPortalLink(summary = {}) {
  return buildPortalLink(summary.hoUrl || HO_PORTAL_URL, summary);
}

function buildApprovalLink(formSummary = {}) {
  return buildPortalLink(
    formSummary.approvalUrl || APPROVER_PORTAL_URL,
    formSummary
  );
}

function collectPresentImageFields(summary = {}) {
  const seen = new Set();
  const fields = {};

  for (const item of IMAGE_FIELD_CANDIDATES) {
    const cleanUrl = String(summary[item.prop] || "").trim();
    if (!cleanUrl || cleanUrl.toLowerCase() === "none" || seen.has(cleanUrl)) {
      continue;
    }
    seen.add(cleanUrl);
    fields[item.key] = cleanUrl;
  }

  return fields;
}

function formatTableValue(key, rawValue) {
  const strVal = String(rawValue ?? "").trim();
  if (/^https?:\/\//i.test(strVal)) {
    const safeUrl = escapeHtml(strVal);
    return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a>`;
  }
  return escapeHtml(strVal || (key.includes("Image") ? "None" : "N/A"));
}

function buildNotificationHtml(subject, payload) {
  const greeting = payload._greeting || "Hello";

  const entries = Object.entries(payload || {}).filter(
    ([key]) =>
      !key.startsWith("_") && key !== "excelBase64" && key !== "fileName"
  );

  const hasPortalLinkRow = entries.some(([key]) =>
    /portal|login|approve|verify/i.test(key)
  );
  if (!hasPortalLinkRow) {
    entries.push(["Portal Login", FINANCE_PORTAL_URL]);
  }

  const rowsHtml = entries
    .map(
      ([key, val]) =>
        `<tr>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;font-weight:bold;background:#f8fafc;">${escapeHtml(
            key
          )}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;">${formatTableValue(
            key,
            val
          )}</td>
        </tr>`
    )
    .join("");

  return `
    <div style="font-family: Arial, sans-serif; color: #1e293b; line-height: 1.5;">
      <p style="margin: 0 0 8px 0; font-size: 15px;">${escapeHtml(greeting)}</p>
      <h3 style="color: #0f766e; margin: 0 0 10px 0;">${escapeHtml(subject)}</h3>
      <p style="margin: 0 0 12px 0;">
        <strong>Portal Login:</strong>
        <a href="${FINANCE_PORTAL_URL}" target="_blank" rel="noopener noreferrer">${FINANCE_PORTAL_URL}</a>
      </p>
      <table style="border-collapse: collapse; width: 100%; max-width: 720px;">
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function getTodayIstDateString() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function getApprovalDateIst(item) {
  const raw =
    item.approvedAt || item.approvedDate || item.updatedAt || item.date;
  if (!raw) return "";
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function buildApprovedPaymentsExcelBase64(records, reportDate) {
  const headers = [
    "Req ID",
    "Request Date",
    "Requested By",
    "Verified By",
    "HO Verifier (Sandip)",
    "HO Approved By",
    "Final Approved By",
    "Party Name",
    "Nature of Payment",
    "Amount (INR)",
    "Account Holder Name",
    "Account Number",
    "IFSC Code",
    "Status",
    "Product / Bill Image",
    "Bank Proof Image",
    "Portal Link",
  ];

  const totalAmount = records.reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );

  const headerCells = headers
    .map(
      (h) =>
        `<th style="background:#0f766e;color:#ffffff;font-weight:bold;border:1px solid #cbd5e1;padding:8px;">${escapeHtml(
          h
        )}</th>`
    )
    .join("");

  const bodyRows = records
    .map((item) => {
      const cells = [
        item.reqId || "",
        item.date || "",
        item.requestedBy || "",
        item.supportingVerifiedBy || "",
        item.sandipVerifiedBy || "-",
        item.hoVerifiedBy || "-",
        item.approvedBy || "Gautam",
        item.partyName || "",
        item.natureOfPayment || "",
        Number(item.amount || 0).toFixed(2),
        item.bankDetails?.accountHolderName || "",
        item.bankDetails?.accountNumber || "",
        item.bankDetails?.ifscCode || "",
        item.status || "Approved",
        item.productImage || "",
        item.bankProofImage || "",
        FINANCE_PORTAL_URL,
      ];

      return `<tr>${cells
        .map((val, idx) => {
          const styleExtra = idx === 11 ? "mso-number-format:'\\@';" : "";
          return `<td style="border:1px solid #cbd5e1;padding:6px;${styleExtra}">${escapeHtml(
            val
          )}</td>`;
        })
        .join("")}</tr>`;
    })
    .join("");

  const htmlSheet = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:x="urn:schemas-microsoft-com:office:excel"
          xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8" /></head>
      <body>
        <table>
          <thead>
            <tr>
              <th colspan="${headers.length}" style="font-size:14px;font-weight:bold;text-align:left;padding:8px;">
                NettZero Approved Payments (${escapeHtml(reportDate)}) — Portal: ${FINANCE_PORTAL_URL}
              </th>
            </tr>
            <tr>${headerCells}</tr>
          </thead>
          <tbody>
            ${bodyRows}
            <tr>
              <td colspan="9" style="font-weight:bold;border:1px solid #cbd5e1;padding:8px;text-align:right;">
                Total Approved Amount (INR)
              </td>
              <td style="font-weight:bold;border:1px solid #cbd5e1;padding:8px;">
                ${totalAmount.toFixed(2)}
              </td>
              <td colspan="7" style="border:1px solid #cbd5e1;padding:8px;"></td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  `;

  return btoa(unescape(encodeURIComponent(htmlSheet)));
}

async function postNotificationPayload(recipients, payload) {
  const validEmails = [
    ...new Set((recipients || []).map((e) => String(e).trim()).filter(Boolean)),
  ];

  if (validEmails.length === 0) {
    throw new Error("No valid recipient email address provided.");
  }

  const primaryRecipient = validEmails[0];
  const ccRecipients = validEmails
    .slice(1)
    .filter((email) => email.toLowerCase() !== primaryRecipient.toLowerCase());

  if (APPS_SCRIPT_MAIL_URL) {
    const subject = payload._subject || "NettZero Finance Notification";
    const bodyHtml = buildNotificationHtml(subject, payload);

    const requestBody = {
      to: primaryRecipient,
      cc: ccRecipients.join(","),
      subject,
      body: bodyHtml,
    };

    if (payload.excelBase64 && payload.fileName) {
      requestBody.excelBase64 = payload.excelBase64;
      requestBody.fileName = payload.fileName;
    }

    await fetch(APPS_SCRIPT_MAIL_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(requestBody),
    });

    return { ok: true, via: "apps-script" };
  }

  const endpoint = `${FORMSUBMIT_BASE}/${encodeURIComponent(primaryRecipient)}`;
  const formBody = new URLSearchParams();
  Object.entries(payload || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      formBody.append(key, String(value));
    }
  });

  if (ccRecipients.length > 0) {
    formBody.append("_cc", ccRecipients.join(","));
  }

  await fetch(endpoint, {
    method: "POST",
    mode: "no-cors",
    body: formBody,
  });

  return { ok: true, opaque: true };
}

/**
 * Layer 1 -> Layer 2: Requester -> Supporting Verifier (Hemant or Priyanka)
 */
export async function sendFormEmailToRecipients(recipients, formSummary) {
  const formattedAmount = `₹${Number(formSummary.amount || 0).toFixed(2)}`;
  const assignedVerifier =
    formSummary.assignedVerifier || getAssignedVerifier(formSummary.requestedBy);
  const portalLink = buildApprovalLink(formSummary);
  const greeting = `Hello ${assignedVerifier}`;

  const subject = `[NettZero Finance Request - ${formSummary.actionType}] ${formSummary.partyName} (${formattedAmount})`;

  return postNotificationPayload(recipients, {
    _from: "NettZero Finance Request",
    _subject: subject,
    _greeting: greeting,
    _template: "table",
    _captcha: "false",
    "Request ID": formSummary.reqId || "Pending / Assigned on Save",
    Action: formSummary.actionType,
    "Requested By": formSummary.requestedBy,
    "Assigned Verifier": assignedVerifier,
    "Request Date": formSummary.date,
    "Party Name": formSummary.partyName,
    "Nature of Payment": formSummary.natureOfPayment,
    Amount: formattedAmount,
    "Account Holder Name": formSummary.accountHolderName,
    "Account Number": formSummary.accountNumber,
    "IFSC Code": formSummary.ifscCode,
    "Product / Bill Image": formSummary.productImageUrl || "None",
    "Bank Proof Image": formSummary.bankProofUrl || "None",
    "Portal Link": portalLink,
  });
}

/**
 * Layer 2 -> Layer 3: Supporting Verifier (Hemant / Priyanka) -> Sandip (HO Verifier)
 */
export async function sendVerifiedEmailToSandip(
  verificationSummary,
  extraEmails = []
) {
  const recipients = [
    ...new Set(
      [SANDIP_EMAIL, ...(extraEmails || [])]
        .map((e) => String(e || "").trim())
        .filter(Boolean)
    ),
  ];

  const formattedAmount = `₹${Number(verificationSummary.amount || 0).toFixed(2)}`;
  const verifiedBy = verificationSummary.verifiedBy || "Verifier";
  const presentImages = collectPresentImageFields(verificationSummary);
  const sandipPortalLink = buildSandipPortalLink(verificationSummary);

  const subject = `[NettZero Finance - Ready for Sandip HO Verification] ${verificationSummary.partyName} (${formattedAmount})`;

  return postNotificationPayload(recipients, {
    _from: "NettZero Finance Request",
    _subject: subject,
    _greeting: "Hello Sandip",
    _template: "table",
    _captcha: "false",
    "Request ID": verificationSummary.reqId || "N/A",
    "Verified By": verifiedBy,
    "Requested By": verificationSummary.requestedBy || "N/A",
    "Request Date": verificationSummary.date || "N/A",
    "Party Name": verificationSummary.partyName || "N/A",
    "Nature of Payment": verificationSummary.natureOfPayment || "N/A",
    Amount: formattedAmount,
    "Account Holder Name": verificationSummary.accountHolderName || "N/A",
    "Account Number": verificationSummary.accountNumber || "N/A",
    "IFSC Code": verificationSummary.ifscCode || "N/A",
    ...presentImages,
    "Sandip Verification Link": sandipPortalLink,
  });
}

/**
 * Layer 3 -> Layer 4: Sandip (HO Verifier) -> HO Approvers (Rajeev Ji & Vinod)
 */
export async function sendVerifiedEmailToHo(
  verificationSummary,
  extraEmails = []
) {
  const recipients = [
    ...new Set(
      [...HO_VERIFIER_EMAILS, ...(extraEmails || [])]
        .map((e) => String(e || "").trim())
        .filter(Boolean)
    ),
  ];

  const formattedAmount = `₹${Number(verificationSummary.amount || 0).toFixed(2)}`;
  const verifiedBy = verificationSummary.verifiedBy || "Sandip (HO Verifier)";
  const presentImages = collectPresentImageFields(verificationSummary);
  const hoPortalLink = buildHoPortalLink(verificationSummary);

  const subject = `[NettZero Finance - Ready for HO Approval] ${verificationSummary.partyName} (${formattedAmount})`;

  return postNotificationPayload(recipients, {
    _from: "NettZero Finance Request",
    _subject: subject,
    _greeting: "Hello Rajeev Ji & Vinod",
    _template: "table",
    _captcha: "false",
    "Request ID": verificationSummary.reqId || "N/A",
    "Verification Trail": verifiedBy,
    "Requested By": verificationSummary.requestedBy || "N/A",
    "Request Date": verificationSummary.date || "N/A",
    "Party Name": verificationSummary.partyName || "N/A",
    "Nature of Payment": verificationSummary.natureOfPayment || "N/A",
    Amount: formattedAmount,
    "Account Holder Name": verificationSummary.accountHolderName || "N/A",
    "Account Number": verificationSummary.accountNumber || "N/A",
    "IFSC Code": verificationSummary.ifscCode || "N/A",
    ...presentImages,
    "HO Approval Link": hoPortalLink,
  });
}

/**
 * Layer 4 -> Layer 5: HO Approvers (Rajeev / Vinod) -> Final Approver (Gautam sir)
 */
export async function sendVerifiedEmailToApprover(
  verificationSummary,
  extraEmails = []
) {
  const recipients = [
    ...new Set(
      [APPROVER_EMAIL, ...(extraEmails || [])]
        .map((e) => String(e || "").trim())
        .filter(Boolean)
    ),
  ];

  const formattedAmount = `₹${Number(verificationSummary.amount || 0).toFixed(2)}`;
  const verifiedBy = verificationSummary.verifiedBy || "HO Desk";
  const presentImages = collectPresentImageFields(verificationSummary);
  const approvalLink = buildApprovalLink(verificationSummary);

  const subject = `[NettZero Finance Request - HO Approved for Final Approval] ${verificationSummary.partyName} (${formattedAmount})`;

  return postNotificationPayload(recipients, {
    _from: "NettZero Finance Request",
    _subject: subject,
    _greeting: "Hello Gautam sir",
    _template: "table",
    _captcha: "false",
    "Request ID": verificationSummary.reqId || "N/A",
    "Verification Trail": verifiedBy,
    "Requested By": verificationSummary.requestedBy || "N/A",
    "Request Date": verificationSummary.date || "N/A",
    "Party Name": verificationSummary.partyName || "N/A",
    "Nature of Payment": verificationSummary.natureOfPayment || "N/A",
    Amount: formattedAmount,
    "Account Holder Name": verificationSummary.accountHolderName || "N/A",
    "Account Number": verificationSummary.accountNumber || "N/A",
    "IFSC Code": verificationSummary.ifscCode || "N/A",
    ...presentImages,
    "Review & Approve Link": approvalLink,
  });
}

/**
 * After Layer 5 Final Approval -> Send Excel of ALL payments approved TODAY
 */
export async function sendApprovedEmailNotification(
  approvalSummary,
  allApprovedRecords = [],
  extraEmails = []
) {
  const todayIst = getTodayIstDateString();

  const todaysApproved = (allApprovedRecords || []).filter(
    (item) =>
      String(item.status || "").trim() === "Approved" &&
      getApprovalDateIst(item) === todayIst
  );

  const currentId = approvalSummary.recordId || approvalSummary._id;
  const alreadyIncluded = todaysApproved.some(
    (item) =>
      (currentId && item._id === currentId) ||
      (approvalSummary.reqId && item.reqId === approvalSummary.reqId)
  );

  const recordsForExcel = alreadyIncluded
    ? todaysApproved
    : [
        ...todaysApproved,
        {
          _id: currentId,
          reqId: approvalSummary.reqId,
          date: approvalSummary.date,
          requestedBy: approvalSummary.requestedBy,
          supportingVerifiedBy: approvalSummary.verifiedBy,
          sandipVerifiedBy: approvalSummary.sandipVerifiedBy || "-",
          hoVerifiedBy: approvalSummary.hoVerifiedBy || "-",
          approvedBy: approvalSummary.approvedBy || "Gautam",
          partyName: approvalSummary.partyName,
          natureOfPayment: approvalSummary.natureOfPayment,
          amount: approvalSummary.amount,
          bankDetails: {
            accountHolderName: approvalSummary.accountHolderName || "",
            accountNumber: approvalSummary.accountNumber || "",
            ifscCode: approvalSummary.ifscCode || "",
          },
          status: "Approved",
          productImage: approvalSummary.productImageUrl || "",
          bankProofImage: approvalSummary.bankProofUrl || "",
        },
      ];

  const recipients = [
    ...new Set(
      [VINOD_EMAIL, APPROVER_EMAIL, RAJEEV_EMAIL, SANDIP_EMAIL, ...(extraEmails || [])]
        .map((e) => String(e || "").trim())
        .filter(Boolean)
    ),
  ];

  const totalAmount = recordsForExcel.reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );
  const formattedTotal = `₹${totalAmount.toFixed(2)}`;
  const approvedBy = approvalSummary.approvedBy || "Gautam";
  const fileName = `NettZero_Approved_Payments_${todayIst}.xls`;
  const excelBase64 = buildApprovedPaymentsExcelBase64(
    recordsForExcel,
    todayIst
  );
  const portalLink = buildPortalLink(FINANCE_PORTAL_URL, approvalSummary);

  const subject = `[NettZero Approved Payments - ${todayIst}] ${recordsForExcel.length} Approved (${formattedTotal})`;

  return postNotificationPayload(recipients, {
    _from: "NettZero Finance Approval",
    _subject: subject,
    _greeting: "Hello Vinod",
    _template: "table",
    _captcha: "false",
    "Approval Date (IST)": todayIst,
    "Approved By": approvedBy,
    "Today's Approved Count": String(recordsForExcel.length),
    "Today's Total Amount": formattedTotal,
    "Latest Approved Party": approvalSummary.partyName || "N/A",
    "Latest Approved Amount": `₹${Number(approvalSummary.amount || 0).toFixed(
      2
    )}`,
    "Portal Link": portalLink,
    "Excel File": fileName,
    excelBase64,
    fileName,
  });
}