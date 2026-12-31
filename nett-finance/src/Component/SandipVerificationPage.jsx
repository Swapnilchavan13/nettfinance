import React, { useState, useEffect, useCallback } from "react";
import { SANDIP_VERIFIER_USER, verifyCredentials } from "./authConfig";
import {
  fetchFinanceRequests,
  sandipVerifyFinanceRequest,
  resolveFileUrl,
} from "./financeApi";
import { sendVerifiedEmailToHo } from "./emailNotifier";

const LOGO_URL = "https://www.nettzero.world/assets/nettzero-logo-BKGpa6vk.webp";
const SANDIP_AUTH_KEY = "nz_sandip_verifier_auth";
const UPLOADS_BASE_URL = "https://microoffsets.nettzero.world/api";

function buildPublicUploadUrl(rawValue) {
  if (!rawValue) return "";
  const resolved = resolveFileUrl(rawValue) || String(rawValue).trim();
  if (!resolved) return "";
  if (/^https?:\/\//i.test(resolved)) return resolved;
  if (resolved.startsWith("/")) return `${UPLOADS_BASE_URL}${resolved}`;
  return `${UPLOADS_BASE_URL}/api/uploads/${resolved}`;
}

export default function SandipVerificationPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(
    () => localStorage.getItem(SANDIP_AUTH_KEY) === "true"
  );
  const [username, setUsername] = useState(SANDIP_VERIFIER_USER.name);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const [rejectComments, setRejectComments] = useState({});
  const [activeRejectId, setActiveRejectId] = useState(null);

  const loadRequests = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const data = await fetchFinanceRequests({
        status: "Verified,Sandip Verified,HO Verified,Approved,Rejected",
      });
      setRequests(data);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      loadRequests();
    }
  }, [isAuthenticated, loadRequests]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError("");
    const valid = await verifyCredentials(
      username.trim(),
      password,
      "SANDIP_VERIFIER"
    );
    if (valid) {
      setIsAuthenticated(true);
      localStorage.setItem(SANDIP_AUTH_KEY, "true");
      setPassword("");
    } else {
      setAuthError("Unauthorized credentials for Sandip HO Verification Portal.");
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    localStorage.removeItem(SANDIP_AUTH_KEY);
    setRequests([]);
  };

  const handleSandipAction = async (item, action) => {
    if (busyId) return;

    const comment = (rejectComments[item._id] || "").trim();
    if (action === "REJECT" && !comment) {
      setActiveRejectId(item._id);
      alert("Please enter a rejection remark before rejecting.");
      return;
    }

    setBusyId(item._id);
    try {
      await sandipVerifyFinanceRequest(
        item._id,
        action,
        SANDIP_VERIFIER_USER.name,
        comment
      );

      const nextStatus = action === "VERIFY" ? "Sandip Verified" : "Rejected";
      setRequests((prev) =>
        prev.map((row) =>
          row._id === item._id
            ? {
                ...row,
                status: nextStatus,
                sandipVerifiedBy:
                  action === "VERIFY"
                    ? `HO Verified by ${SANDIP_VERIFIER_USER.name}`
                    : `Rejected by ${SANDIP_VERIFIER_USER.name}`,
                rejectionComment: action === "REJECT" ? comment : "",
              }
            : row
        )
      );

      if (action === "VERIFY") {
        sendVerifiedEmailToHo({
          reqId: item.reqId,
          recordId: item._id,
          verifiedBy: `${item.supportingVerifiedBy} -> HO Verifier (${SANDIP_VERIFIER_USER.name})`,
          requestedBy: item.requestedBy,
          date: item.date,
          partyName: item.partyName,
          natureOfPayment: item.natureOfPayment,
          amount: item.amount,
          accountHolderName: item.bankDetails?.accountHolderName || "",
          accountNumber: item.bankDetails?.accountNumber || "",
          ifscCode: item.bankDetails?.ifscCode || "",
          productImageUrl: buildPublicUploadUrl(item.productImage),
          bankProofUrl: buildPublicUploadUrl(item.bankProofImage),
        }).catch((mailErr) => {
          const detailedError =
            mailErr?.text || mailErr?.message || JSON.stringify(mailErr);
          console.error("HO approver email error details:", mailErr);
          alert(
            `Verified by Sandip, but email to Rajeev Ji / Vinod failed: ${detailedError}`
          );
        });
      } else {
        setActiveRejectId(null);
        setRejectComments((prev) => {
          const next = { ...prev };
          delete next[item._id];
          return next;
        });
      }

      await loadRequests({ silent: true });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyId(null);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="nz-auth-wrapper">
        <div className="nz-auth-card">
          <img src={LOGO_URL} alt="NettZero Logo" />
          <h2>HO Verifier Portal (Sandip)</h2>
          <p>{SANDIP_VERIFIER_USER.email}</p>
          <form onSubmit={handleLogin} autoComplete="off">
            <div className="nz-form-group">
              <label>Verifier Name</label>
              <input
                type="text"
                className="nz-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
            <div className="nz-form-group">
              <label>Password</label>
              <input
                type="password"
                className="nz-input"
                placeholder="Enter Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {authError && <div className="nz-error">{authError}</div>}
            <button
              type="submit"
              className="nz-btn-primary"
              style={{ marginTop: "1rem" }}
            >
              Login to HO Verifier Portal
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="nz-page-header">
        <div className="nz-user-badge">
          <span>HO Verifier Dashboard — Logged in as:</span>
          <span style={{ color: "#0f766e", fontSize: "1.05rem" }}>
            {SANDIP_VERIFIER_USER.name} ({SANDIP_VERIFIER_USER.email})
          </span>
        </div>
        <button className="nz-logout-btn" onClick={handleLogout}>
          Logout
        </button>
      </div>

      <div className="nz-card">
        <h3 className="nz-card-title">
          Layer 3: HO Verification Queue (Sandip)
        </h3>
        <div className="nz-table-responsive">
          <table className="nz-table">
            <thead>
              <tr>
                <th>Req ID</th>
                <th>Requested By</th>
                <th>Date</th>
                <th>Party Name</th>
                <th>Nature</th>
                <th>Amount (₹)</th>
                <th>Bank Details</th>
                <th>Verifier</th>
                <th>Image</th>
                <th>Bank Proof</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="12" style={{ textAlign: "center" }}>
                    Loading...
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan="12" style={{ textAlign: "center", color: "#64748b" }}>
                    No requests awaiting Sandip's HO verification.
                  </td>
                </tr>
              ) : (
                requests.map((item) => {
                  const imgUrl = resolveFileUrl(item.productImage);
                  const bankImgUrl = resolveFileUrl(item.bankProofImage);
                  const isRowBusy = busyId === item._id;
                  const showRejectBox =
                    activeRejectId === item._id ||
                    Boolean(rejectComments[item._id]);

                  return (
                    <tr key={item._id}>
                      <td><strong>{item.reqId}</strong></td>
                      <td>{item.requestedBy}</td>
                      <td>{item.date}</td>
                      <td>{item.partyName}</td>
                      <td>{item.natureOfPayment}</td>
                      <td><strong>₹{Number(item.amount).toFixed(2)}</strong></td>
                      <td>
                        <div>{item.bankDetails?.accountHolderName}</div>
                        <small style={{ color: "#64748b" }}>
                          A/C: {item.bankDetails?.accountNumber} | IFSC:{" "}
                          {item.bankDetails?.ifscCode}
                        </small>
                      </td>
                      <td>{item.supportingVerifiedBy}</td>
                      <td>
                        {imgUrl ? (
                          <a href={imgUrl} target="_blank" rel="noreferrer">
                            <img src={imgUrl} alt="Proof" className="nz-thumb" />
                          </a>
                        ) : (
                          <span style={{ color: "#94a3b8", fontSize: "0.8rem" }}>None</span>
                        )}
                      </td>
                      <td>
                        {bankImgUrl ? (
                          <a href={bankImgUrl} target="_blank" rel="noreferrer">
                            <img src={bankImgUrl} alt="Bank Proof" className="nz-thumb" />
                          </a>
                        ) : (
                          <span style={{ color: "#94a3b8", fontSize: "0.8rem" }}>No Proof</span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`nz-badge ${
                            item.status === "Approved"
                              ? "badge-approved"
                              : item.status === "HO Verified" ||
                                item.status === "Sandip Verified"
                              ? "badge-verified"
                              : item.status === "Rejected"
                              ? "badge-rejected"
                              : "badge-pending"
                          }`}
                        >
                          {item.status}
                        </span>
                        {item.status === "Rejected" && item.rejectionComment && (
                          <div
                            style={{
                              marginTop: "4px",
                              fontSize: "0.78rem",
                              color: "#b91c1c",
                              maxWidth: "180px",
                              lineHeight: 1.35,
                            }}
                          >
                            <strong>Remark:</strong> {item.rejectionComment}
                          </div>
                        )}
                      </td>
                      <td>
                        {item.status === "Verified" ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="nz-action-btn btn-verify"
                                disabled={isRowBusy}
                                onClick={() => handleSandipAction(item, "VERIFY")}
                              >
                                {isRowBusy ? "Saving..." : "Verify"}
                              </button>
                              <button
                                type="button"
                                className="nz-action-btn btn-reject"
                                disabled={isRowBusy}
                                onClick={() => {
                                  if (!showRejectBox) {
                                    setActiveRejectId(item._id);
                                  } else {
                                    handleSandipAction(item, "REJECT");
                                  }
                                }}
                              >
                                {showRejectBox ? "Confirm Reject" : "Reject"}
                              </button>
                            </div>
                            {showRejectBox && (
                              <input
                                type="text"
                                className="nz-input"
                                placeholder="Enter rejection remark..."
                                value={rejectComments[item._id] || ""}
                                disabled={isRowBusy}
                                onChange={(e) =>
                                  setRejectComments((prev) => ({
                                    ...prev,
                                    [item._id]: e.target.value,
                                  }))
                                }
                                style={{ fontSize: "0.82rem", padding: "6px 8px", minWidth: "200px" }}
                              />
                            )}
                          </div>
                        ) : (
                          <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                            {item.hoVerifiedBy || item.sandipVerifiedBy || item.approvedBy}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}