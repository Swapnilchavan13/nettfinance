import React, { useState, useEffect, useCallback } from "react";
import { APPROVER_USER, verifyCredentials } from "./authConfig";
import {
  fetchFinanceRequests,
  approveFinanceRequest,
  deleteFinanceRequest,
  getApprovedCsvDownloadUrl,
  resolveFileUrl,
} from "./financeApi";

const LOGO_URL = "https://www.nettzero.world/assets/nettzero-logo-BKGpa6vk.webp";
const APPROVER_AUTH_KEY = "nz_approver_auth";

export default function ApprovalPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(
    () => localStorage.getItem(APPROVER_AUTH_KEY) === "true"
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [verifiedRequests, setVerifiedRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const [rejectComments, setRejectComments] = useState({});
  const [activeRejectId, setActiveRejectId] = useState(null);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const loadVerifiedRequests = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const data = await fetchFinanceRequests({
        status: "HO Verified,Approved,Rejected",
      });
      setVerifiedRequests(data);
      return data;
    } catch (err) {
      console.error(err);
      return [];
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      loadVerifiedRequests();
    }
  }, [isAuthenticated, loadVerifiedRequests]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError("");
    const valid = await verifyCredentials(username.trim(), password, "APPROVER");
    if (valid) {
      setIsAuthenticated(true);
      localStorage.setItem(APPROVER_AUTH_KEY, "true");
      setPassword("");
    } else {
      setAuthError("Unauthorized credentials for Final Approval Portal.");
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    localStorage.removeItem(APPROVER_AUTH_KEY);
    setVerifiedRequests([]);
  };

  const handleRejectCommentChange = (id, value) => {
    setRejectComments((prev) => ({ ...prev, [id]: value }));
  };

  const handleApprovalAction = async (item, action) => {
    if (busyId) return;

    const comment = (rejectComments[item._id] || "").trim();
    if (action === "REJECT" && !comment) {
      setActiveRejectId(item._id);
      alert("Please enter a comment explaining why the request is rejected.");
      return;
    }

    setBusyId(item._id);
    try {
      await approveFinanceRequest(
        item._id,
        action,
        APPROVER_USER.name,
        comment
      );

      setVerifiedRequests((prev) =>
        prev.map((entry) =>
          entry._id === item._id
            ? {
                ...entry,
                status: action === "APPROVE" ? "Approved" : "Rejected",
                approvedBy:
                  action === "APPROVE"
                    ? `Approved by ${APPROVER_USER.name}`
                    : `Rejected by ${APPROVER_USER.name}`,
                rejectionComment:
                  action === "REJECT" ? comment : entry.rejectionComment,
              }
            : entry
        )
      );

      if (action === "REJECT") {
        setActiveRejectId(null);
        setRejectComments((prev) => {
          const next = { ...prev };
          delete next[item._id];
          return next;
        });
      }

      await loadVerifiedRequests({ silent: true });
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
      await loadVerifiedRequests({ silent: true });
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const getFilteredApprovedEntries = () => {
    const approvedOnly = verifiedRequests.filter(
      (item) => item.status === "Approved"
    );
    if (!fromDate && !toDate) return approvedOnly;

    return approvedOnly.filter((item) => {
      if (fromDate && item.date < fromDate) return false;
      if (toDate && item.date > toDate) return false;
      return true;
    });
  };

  const handleDownloadCSV = () => {
    const matching = getFilteredApprovedEntries();
    if (matching.length === 0) {
      alert("No approved entries found within the selected date range to export.");
      return;
    }
    const downloadUrl = getApprovedCsvDownloadUrl(fromDate, toDate);
    window.open(downloadUrl, "_blank", "noopener,noreferrer");
  };

  if (!isAuthenticated) {
    return (
      <div className="nz-auth-wrapper">
        <div className="nz-auth-card">
          <img src={LOGO_URL} alt="NettZero Logo" />
          <h2>Final Approval Portal</h2>
          <p>Restricted access for Final Payment Approver</p>
          <form onSubmit={handleLogin} autoComplete="off">
            <div className="nz-form-group">
              <label>Approver Name</label>
              <input
                type="text"
                className="nz-input"
                placeholder="Enter Approver Name"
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
                placeholder="Enter Approver Password"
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
              Login to Approval Portal
            </button>
          </form>
        </div>
      </div>
    );
  }

  const exportableCount = getFilteredApprovedEntries().length;

  return (
    <div>
      <div className="nz-page-header">
        <div className="nz-user-badge">
          <span>Final Approval Dashboard — Logged in as:</span>
          <span style={{ color: "#0f766e", fontSize: "1.05rem" }}>
            {APPROVER_USER.name}
          </span>
        </div>
        <button className="nz-logout-btn" onClick={handleLogout}>
          Logout
        </button>
      </div>

      <div className="nz-card" style={{ marginBottom: "1.5rem" }}>
        <h3 className="nz-card-title">Download Approved Entries (Excel / CSV)</h3>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "1rem",
            alignItems: "flex-end",
          }}
        >
          <div
            className="nz-form-group"
            style={{ flex: 1, minWidth: "180px", marginBottom: 0 }}
          >
            <label>From Date</label>
            <input
              type="date"
              className="nz-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div
            className="nz-form-group"
            style={{ flex: 1, minWidth: "180px", marginBottom: 0 }}
          >
            <label>To Date</label>
            <input
              type="date"
              className="nz-input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <div style={{ display: "flex", alignItems: "flex-end" }}>
            <button
              type="button"
              className="nz-btn-primary"
              style={{
                backgroundColor: exportableCount > 0 ? "#059669" : "#94a3b8",
                cursor: exportableCount > 0 ? "pointer" : "not-allowed",
                whiteSpace: "nowrap",
              }}
              onClick={handleDownloadCSV}
            >
              Download Excel/CSV ({exportableCount})
            </button>
          </div>
        </div>
      </div>

      <div className="nz-card">
        <h3 className="nz-card-title">
          HO Verified Entries Ready for Payment Approval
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
                <th>Verification Info</th>
                <th>Image</th>
                <th>Bank Proof</th>
                <th>Status</th>
                <th>Approval Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="12" style={{ textAlign: "center" }}>
                    Loading...
                  </td>
                </tr>
              ) : verifiedRequests.length === 0 ? (
                <tr>
                  <td
                    colSpan="12"
                    style={{ textAlign: "center", color: "#64748b" }}
                  >
                    No HO-verified requests pending final approval.
                  </td>
                </tr>
              ) : (
                verifiedRequests.map((item) => {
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
                        <div>{item.supportingVerifiedBy}</div>
                        {item.hoVerifiedBy && (
                          <small style={{ color: "#0f766e" }}>
                            {item.hoVerifiedBy}
                          </small>
                        )}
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
                              : item.status === "Rejected"
                              ? "badge-rejected"
                              : item.status === "HO Verified"
                              ? "badge-verified"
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
                            <strong>Reason:</strong> {item.rejectionComment}
                          </div>
                        )}
                      </td>
                      <td>
                        {item.status === "HO Verified" ? (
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
                                className="nz-action-btn btn-approve"
                                disabled={isRowBusy}
                                onClick={() =>
                                  handleApprovalAction(item, "APPROVE")
                                }
                              >
                                {isRowBusy ? "Approving..." : "Approve Payment"}
                              </button>
                              <button
                                type="button"
                                className="nz-action-btn btn-reject"
                                disabled={isRowBusy}
                                onClick={() => {
                                  if (!showRejectBox) {
                                    setActiveRejectId(item._id);
                                  } else {
                                    handleApprovalAction(item, "REJECT");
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
                                placeholder="Enter reason for rejection..."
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
                              alignItems: "center",
                              gap: "8px",
                            }}
                          >
                            <span
                              style={{
                                fontSize: "0.82rem",
                                color:
                                  item.status === "Rejected"
                                    ? "#b91c1c"
                                    : "#047857",
                                fontWeight: 600,
                              }}
                            >
                              {item.approvedBy || "Awaiting HO Verification"}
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