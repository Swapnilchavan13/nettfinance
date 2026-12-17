const BASE_URL ="https://microoffsets.nettzero.world/api";

export function resolveFileUrl(filePath) {
  if (!filePath) return null;
  if (filePath.startsWith("http")) return filePath;
  return `${BASE_URL}${filePath}`;
}

export async function fetchFinanceRequests(params = {}) {
  const query = new URLSearchParams(params).toString();
  const url = `${BASE_URL}/finance-requests${query ? `?${query}` : ""}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch requests");
  return res.json();
}

export async function createFinanceRequest(formData) {
  const res = await fetch(`${BASE_URL}/finance-requests`, {
    method: "POST",
    body: formData, // Multipart FormData including optional file
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to create request");
  }
  return res.json();
}

export async function updateFinanceRequest(id, formData) {
  const res = await fetch(`${BASE_URL}/finance-requests/${id}`, {
    method: "PUT",
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to update request");
  }
  return res.json();
}

export async function verifyFinanceRequest(id, action, verifierName = "Priyanka") {
  const res = await fetch(`${BASE_URL}/finance-requests/${id}/verify`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, verifierName }),
  });
  if (!res.ok) throw new Error("Failed to update verification status");
  return res.json();
}

export async function approveFinanceRequest(id, action, approverName = "Gautam") {
  const res = await fetch(`${BASE_URL}/finance-requests/${id}/approve`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, approverName }),
  });
  if (!res.ok) throw new Error("Failed to update approval status");
  return res.json();
}

export async function deleteFinanceRequest(id) {
  const res = await fetch(`${BASE_URL}/finance-requests/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete request");
  return res.json();
}

export function getApprovedCsvDownloadUrl(fromDate, toDate) {
  const params = new URLSearchParams();
  if (fromDate) params.append("fromDate", fromDate);
  if (toDate) params.append("toDate", toDate);
  const qs = params.toString();
  return `${BASE_URL}/finance-requests/export/csv${qs ? `?${qs}` : ""}`;
}