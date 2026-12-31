import React, { useState, useEffect, useCallback } from "react";
import { HO_VERIFIER_USERS, verifyCredentials } from "./authConfig";
import {
  fetchFinanceRequests,
  hoVerifyFinanceRequest,
  resolveFileUrl,
} from "./financeApi";
import { sendVerifiedEmailToApprover } from "./emailNotifier";

const LOGO_URL = "https://www.nettzero.world/assets/nettzero-logo-BKGpa6vk.webp";
const HO_USER_KEY = "nz_ho_verifier_user";
const UPLOADS_BASE_URL = "https://microoffsets.nettzero.world/api";

function buildPublicUploadUrl(rawValue) {
  if (!rawValue) return "";
  const resolved = resolveFileUrl(rawValue) || String(rawValue).trim();
  if (!resolved) return "";
  if (/^https?:\/\//i.test(resolved)) return resolved;
  if (resolved.startsWith("/")) return `${UPLOADS_BASE_URL}${resolved}`;
  return `${UPLOADS_BASE_URL}/api/uploads/${resolved}`;
}

export default function HoVerificationPage() {
  const [currentHoUser, setCurrentHoUser] = useState(
    () => localStorage.getItem(HO_USER_KEY) || ""
  );
  const [loginName, setLoginName] = useState(HO_VERIFIER_USERS[0].name);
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
      const allowedStatuses = new Set([
        "Sandip Verified",
        "HO Verified",
        "Approved",
        "Rejected",
      ]);
      const data = await fetchFinanceRequests({
        status: "Sandip Verified,HO Verified,Approved,Rejected",
      });
      const filtered = Array.isArray(data)
        ? data.filter(
            (item) =>
              allowedStatuses.has(item.status) &&
              (item.status !== "HO Verified" ||
                (item.sandipVerifiedBy && item.sandipVerifiedBy !== "-"))
          )
        : [];
      setRequests(filtered);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentHoUser) {
      loadRequests();
    }
  }, [currentHoUser, loadRequests]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError("");
    const valid = await verifyCredentials(loginName, password, "HO_VERIFIER");
    if (valid) {
      setCurrentHoUser(loginName);
      localStorage.setItem(HO_USER_KEY, loginName);
      setPassword("");
    } else {
      setAuthError("Unauthorized credentials for HO Approval Portal.");
    }
  };

  const handleLogout = () => {
    setCurrentHoUser("");
    localStorage.removeItem(HO_USER_KEY);
    setRequests([]);
  };

  const handleHoAction = async (item, action) => {
    if (busyId) return;

    const comment = (rejectComments[item._id] || "").trim();
    if (action === "REJECT" && !comment) {
      setActiveRejectId(item._id);
      alert("Please enter a rejection remark before rejecting.");
      return;
    }

    setBusyId(item._id);
    try {
      await hoVerifyFinanceRequest(item._id, action, currentHoUser, comment);

      setRequests((prev) =>
        prev.map((row) =>
          row._id === item._id
            ? {
                ...row,
                status: action === "VERIFY" ? "HO Verified" : "Rejected",
                hoVerifiedBy:
                  action === "VERIFY"
                    ? `HO Approved by ${currentHoUser}`
                    : `Rejected by ${currentHoUser}`,
                rejectionComment: action === "REJECT" ? comment : "",
              }
            : row
        )
      );

      if (action === "VERIFY") {
        sendVerifiedEmailToApprover({
          reqId: item.reqId,
          recordId: item._id,
          verifiedBy: `${item.supportingVerifiedBy} -> Sandip -> HO (${currentHoUser})`,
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
          console.error("Approver email error details:", mailErr);
          alert(
            `HO approved, but email to Gautam sir failed: ${detailedError}`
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

  if (!currentHoUser) {
    return (
      <div className="nz-auth-wrapper">
        <div className="nz-auth-card">
          <img src={LOGO_URL} alt="NettZero Logo" />
          <h2>HO Approval Portal</h2>
          <p>Select HO Approver (Vinod or Rajeev) and enter password</p>
          <form onSubmit={handleLogin} autoComplete="off">
            <div className="nz-form-group">
              <label>Select HO Approver</label>
              <select
                className="nz-select"
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
              >
                {HO_VERIFIER_USERS.map((user) => (
                  <option key={user.name} value={user.name}>
                    {user.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="nz-form-group">
              <label>Password</label>
              <input
                type="password"
                className="nz-input"
                placeholder="Enter HO Password"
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
              Login to HO Approval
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
          <span>HO Approval Dashboard — Logged in as:</span>
          <span style={{ color: "#0f766e", fontSize: "1.05rem" }}>
            {currentHoUser}
          </span>
        </div>
        <button className="nz-logout-btn" onClick={handleLogout}>
          Logout
        </button>
      </div>

      <div className="nz-card">
        <h3 className="nz-card-title">
          Layer 4: HO Approval Queue (Sandip Verified Entries)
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
                <th>Verification Trail</th>
                <th>Image</th>
                <th>Bank Proof</th>
                <th>Status</th>
                <th>HO Action</th>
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
                    No Sandip-verified requests available in the HO approval queue.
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
                      <td>
                        <div>{item.supportingVerifiedBy}</div>
                        {item.sandipVerifiedBy && (
                          <small style={{ color: "#0f766e" }}>
                            {item.sandipVerifiedBy}
                          </small>
                        )}
                      </td>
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
                        {item.status === "Sandip Verified" ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="nz-action-btn btn-verify"
                                disabled={isRowBusy}
                                onClick={() => handleHoAction(item, "VERIFY")}
                              >
                                {isRowBusy ? "Saving..." : "Approve HO"}
                              </button>
                              <button
                                type="button"
                                className="nz-action-btn btn-reject"
                                disabled={isRowBusy}
                                onClick={() => {
                                  if (!showRejectBox) {
                                    setActiveRejectId(item._id);
                                  } else {
                                    handleHoAction(item, "REJECT");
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
                                placeholder="Enter HO rejection remark..."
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
                            {item.hoVerifiedBy || item.approvedBy}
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