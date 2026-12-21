import React, { useState, useEffect, useCallback } from "react";
import {
  VERIFIER_USERS,
  verifyCredentials,
  getAssignedVerifier,
} from "./authConfig";
import {
  fetchFinanceRequests,
  verifyFinanceRequest,
  deleteFinanceRequest,
  resolveFileUrl,
} from "./financeApi";
import { sendVerifiedEmailToHo } from "./emailNotifier";

const LOGO_URL = "https://www.nettzero.world/assets/nettzero-logo-BKGpa6vk.webp";
const VERIFIER_USER_KEY = "nz_verifier_user";
const UPLOADS_BASE_URL = "https://microoffsets.nettzero.world/api";

function buildPublicUploadUrl(rawValue) {
  if (!rawValue) return "";
  const resolved = resolveFileUrl(rawValue) || String(rawValue).trim();
  if (!resolved) return "";
  if (/^https?:\/\//i.test(resolved)) return resolved;
  if (resolved.startsWith("/")) return `${UPLOADS_BASE_URL}${resolved}`;
  return `${UPLOADS_BASE_URL}/api/uploads/${resolved}`;
}

export default function VerifierPage() {
  const [currentVerifier, setCurrentVerifier] = useState(
    () => localStorage.getItem(VERIFIER_USER_KEY) || ""
  );
  const [loginName, setLoginName] = useState(VERIFIER_USERS[0].name);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const [rejectComments, setRejectComments] = useState({});
  const [activeRejectId, setActiveRejectId] = useState(null);

  const loadRequests = useCallback(async (verifierName, { silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const data = await fetchFinanceRequests();
      const assigned = data.filter((item) => {
        const targetVerifier =
          item.assignedVerifier || getAssignedVerifier(item.requestedBy);
        return targetVerifier === verifierName;
      });
      setRequests(assigned);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentVerifier) {
      loadRequests(currentVerifier);
    }
  }, [currentVerifier, loadRequests]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError("");
    const valid = await verifyCredentials(loginName, password, "VERIFIER");
    if (valid) {
      setCurrentVerifier(loginName);
      localStorage.setItem(VERIFIER_USER_KEY, loginName);
      setPassword("");
    } else {
      setAuthError("Unauthorized credentials for Verifier Portal.");
    }
  };

  const handleLogout = () => {
    setCurrentVerifier("");
    localStorage.removeItem(VERIFIER_USER_KEY);
    setRequests([]);
  };

  const handleRejectCommentChange = (id, value) => {
    setRejectComments((prev) => ({ ...prev, [id]: value }));
  };

  const handleVerificationAction = async (item, action) => {
    if (busyId) return;

    const comment = (rejectComments[item._id] || "").trim();
    if (action === "REJECT" && !comment) {
      setActiveRejectId(item._id);
      alert("Please enter a comment explaining the issue before rejecting.");
      return;
    }

    setBusyId(item._id);
    try {
      await verifyFinanceRequest(item._id, action, currentVerifier, comment);

      const nextStatus = action === "VERIFY" ? "Verified" : "Rejected";
      setRequests((prev) =>
        prev.map((row) =>
          row._id === item._id
            ? {
                ...row,
                status: nextStatus,
                supportingVerifiedBy: currentVerifier,
                rejectionComment: action === "REJECT" ? comment : "",
              }
            : row
        )
      );

      if (action === "VERIFY") {
        sendVerifiedEmailToHo({
          reqId: item.reqId,
          recordId: item._id,
          verifiedBy: currentVerifier,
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
          console.error("HO email error details:", mailErr);
          alert(
            `Request verified, but email to HO Verification (Vinod / Rajeev) failed: ${detailedError}`
          );
        });
      }

      if (action === "REJECT") {
        setActiveRejectId(null);
        setRejectComments((prev) => {
          const next = { ...prev };
          delete next[item._id];
          return next;
        });
      }

      loadRequests(currentVerifier, { silent: true });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await deleteFinanceRequest(id);
      setRequests((prev) => prev.filter((row) => row._id !== id));
      loadRequests(currentVerifier, { silent: true });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyId(null);
    }
  };

  if (!currentVerifier) {
    return (
      <div className="nz-auth-wrapper">
        <div className="nz-auth-card">
          <img src={LOGO_URL} alt="NettZero Logo" />
          <h2>Verifier Portal</h2>
          <p>Select Verifier Officer and enter password</p>
          <form onSubmit={handleLogin} autoComplete="off">
            <div className="nz-form-group">
              <label>Select Verifier</label>
              <select
                className="nz-select"
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
              >
                {VERIFIER_USERS.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="nz-form-group">
              <label>Password</label>
              <input
                type="password"
                className="nz-input"
                placeholder="Enter Verifier Password"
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
              Login to Verify Entries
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
          <span>Verifier Dashboard — Logged in as:</span>
          <span style={{ color: "#0f766e", fontSize: "1.05rem" }}>
            {currentVerifier}
          </span>
        </div>
        <button className="nz-logout-btn" onClick={handleLogout}>
          Logout
        </button>
      </div>

      <div className="nz-card">
        <h3 className="nz-card-title">
          Payment Entries Assigned to {currentVerifier} ({requests.length})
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
                <th>Image</th>
                <th>Bank Proof</th>
                <th>Status</th>
                <th>Verification Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="11" style={{ textAlign: "center" }}>
                    Loading...
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td
                    colSpan="11"
                    style={{ textAlign: "center", color: "#64748b" }}
                  >
                    No payment requests assigned to {currentVerifier} yet.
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
                      <td>
                        <strong>{item.reqId}</strong>
                      </td>
                      <td>{item.requestedBy}</td>
                      <td>{item.date}</td>
                      <td>{item.partyName}</td>
                      <td>{item.natureOfPayment}</td>
                      <td>
                        <strong>₹{Number(item.amount).toFixed(2)}</strong>
                      </td>
                      <td>
                        <div>{item.bankDetails?.accountHolderName}</div>
                        <small style={{ color: "#64748b" }}>
                          A/C: {item.bankDetails?.accountNumber} | IFSC:{" "}
                          {item.bankDetails?.ifscCode}
                        </small>
                      </td>
                      <td>
                        {imgUrl ? (
                          <a href={imgUrl} target="_blank" rel="noreferrer">
                            <img
                              src={imgUrl}
                              alt="Proof"
                              className="nz-thumb"
                            />
                          </a>
                        ) : (
                          <span
                            style={{ color: "#94a3b8", fontSize: "0.8rem" }}
                          >
                            None
                          </span>
                        )}
                      </td>
                      <td>
                        {bankImgUrl ? (
                          <a href={bankImgUrl} target="_blank" rel="noreferrer">
                            <img
                              src={bankImgUrl}
                              alt="Cancelled Cheque / Passbook"
                              className="nz-thumb"
                            />
                          </a>
                        ) : (
                          <span
                            style={{ color: "#94a3b8", fontSize: "0.8rem" }}
                          >
                            No Proof
                          </span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`nz-badge ${
                            item.status === "Approved"
                              ? "badge-approved"
                              : item.status === "HO Verified" ||
                                item.status === "Verified"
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
                            <strong>Comment:</strong> {item.rejectionComment}
                          </div>
                        )}
                      </td>
                      <td>
                        {item.status === "Pending Verification" ? (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: "6px",
                            }}
                          >
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="nz-action-btn btn-verify"
                                disabled={isRowBusy}
                                onClick={() =>
                                  handleVerificationAction(item, "VERIFY")
                                }
                              >
                                {isRowBusy ? "Verifying..." : "Verify"}
                              </button>
                              <button
                                type="button"
                                className="nz-action-btn btn-reject"
                                disabled={isRowBusy}
                                onClick={() => {
                                  if (!showRejectBox) {
                                    setActiveRejectId(item._id);
                                  } else {
                                    handleVerificationAction(item, "REJECT");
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
                                placeholder="Enter issue / reason for requester..."
                                value={rejectComments[item._id] || ""}
                                disabled={isRowBusy}
                                onChange={(e) =>
                                  handleRejectCommentChange(
                                    item._id,
                                    e.target.value
                                  )
                                }
                                style={{
                                  fontSize: "0.82rem",
                                  padding: "6px 8px",
                                  minWidth: "200px",
                                }}
                              />
                            )}
                          </div>
                        ) : (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: "4px",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "8px",
                              }}
                            >
                              <span
                                style={{
                                  fontSize: "0.82rem",
                                  color: "#64748b",
                                }}
                              >
                                {item.hoVerifiedBy || item.supportingVerifiedBy}
                              </span>
                              <button
                                type="button"
                                className="nz-action-btn btn-reject"
                                disabled={isRowBusy}
                                onClick={() => handleDelete(item._id)}
                              >
                                Delete
                              </button>
                            </div>
                            {item.status === "Rejected" &&
                              item.rejectionComment && (
                                <span
                                  style={{
                                    fontSize: "0.78rem",
                                    color: "#b91c1c",
                                    maxWidth: "220px",
                                    lineHeight: 1.35,
                                  }}
                                >
                                  Reason: {item.rejectionComment}
                                </span>
                              )}
                          </div>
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