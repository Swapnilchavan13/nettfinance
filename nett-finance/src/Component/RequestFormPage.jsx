import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  REQUESTER_USERS,
  verifyCredentials,
  getAssignedVerifier,
} from "./authConfig";
import {
  fetchFinanceRequests,
  createFinanceRequest,
  updateFinanceRequest,
  deleteFinanceRequest,
  resolveFileUrl,
} from "./financeApi";
import {
  getRecipientsForRequester,
  sendFormEmailToRecipients,
} from "./emailNotifier";

const LOGO_URL = "https://www.nettzero.world/assets/nettzero-logo-BKGpa6vk.webp";
const REQ_USER_KEY = "nz_req_user";
const UPLOADS_BASE_URL = "https://microoffsets.nettzero.world/api";

// Optional extra email IDs to always notify alongside the assigned verifier (Hemant or Priyanka)
const EXTRA_RECIPIENTS = [
  "ahemant924@gmail.com",
];

// Compress large images in-browser so uploads finish much faster
async function compressImageIfNeeded(file, maxDimension = 1280, quality = 0.78) {
  if (!file || !file.type.startsWith("image/")) return file;
  if (file.size < 400 * 1024) return file; // Already small (< 400 KB)

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;

      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, "");
          resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
        },
        "image/jpeg",
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

function buildPublicUploadUrl(rawValue) {
  if (!rawValue) return "";
  const resolved = resolveFileUrl(rawValue) || String(rawValue).trim();
  if (!resolved) return "";
  if (/^https?:\/\//i.test(resolved)) return resolved;
  if (resolved.startsWith("/")) return `${UPLOADS_BASE_URL}${resolved}`;
  return `${UPLOADS_BASE_URL}/api/uploads/${resolved}`;
}

export default function RequestFormPage() {
  const [currentUser, setCurrentUser] = useState(
    () => localStorage.getItem(REQ_USER_KEY) || ""
  );
  const [loginName, setLoginName] = useState(REQUESTER_USERS[0].name);
  const [loginPassword, setLoginPassword] = useState("");
  const [authError, setAuthError] = useState("");

  // Form states
  const [editingId, setEditingId] = useState(null);
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [partyName, setPartyName] = useState("");
  const [natureOfPayment, setNatureOfPayment] = useState("");
  const [amount, setAmount] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [bankProofFile, setBankProofFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const productInputRef = useRef(null);
  const bankProofInputRef = useRef(null);

  const [userRecords, setUserRecords] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadUserRecords = useCallback(async (userName) => {
    try {
      setLoading(true);
      const data = await fetchFinanceRequests({ requestedBy: userName });
      setUserRecords(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadUserRecords(currentUser);
    }
  }, [currentUser, loadUserRecords]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError("");
    const isValid = await verifyCredentials(loginName, loginPassword, "REQUESTER");
    if (isValid) {
      setCurrentUser(loginName);
      localStorage.setItem(REQ_USER_KEY, loginName);
      setLoginPassword("");
    } else {
      setAuthError("Invalid password for selected user.");
    }
  };

  const handleLogout = () => {
    setCurrentUser("");
    localStorage.removeItem(REQ_USER_KEY);
    setUserRecords([]);
    resetForm();
  };

  const resetForm = () => {
    setEditingId(null);
    setDate(new Date().toISOString().split("T")[0]);
    setPartyName("");
    setNatureOfPayment("");
    setAmount("");
    setAccountHolderName("");
    setAccountNumber("");
    setIfscCode("");
    setImageFile(null);
    setBankProofFile(null);
    if (productInputRef.current) productInputRef.current.value = "";
    if (bankProofInputRef.current) bankProofInputRef.current.value = "";
  };

  const handleEditClick = (item) => {
    setEditingId(item._id);
    setDate(item.date);
    setPartyName(item.partyName);
    setNatureOfPayment(item.natureOfPayment);
    setAmount(item.amount);
    setAccountHolderName(item.bankDetails?.accountHolderName || "");
    setAccountNumber(item.bankDetails?.accountNumber || "");
    setIfscCode(item.bankDetails?.ifscCode || "");
    setImageFile(null);
    setBankProofFile(null);
    if (productInputRef.current) productInputRef.current.value = "";
    if (bankProofInputRef.current) bankProofInputRef.current.value = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDeleteClick = async (id) => {
    try {
      await deleteFinanceRequest(id);
      await loadUserRecords(currentUser);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      // Compress images in parallel before uploading
      const [optimizedProductFile, optimizedBankFile] = await Promise.all([
        imageFile ? compressImageIfNeeded(imageFile) : Promise.resolve(null),
        bankProofFile ? compressImageIfNeeded(bankProofFile) : Promise.resolve(null),
      ]);

      const formData = new FormData();
      formData.append("requestedBy", currentUser);
      formData.append("date", date);
      formData.append("partyName", partyName);
      formData.append("natureOfPayment", natureOfPayment);
      formData.append("amount", amount);
      formData.append("accountHolderName", accountHolderName);
      formData.append("accountNumber", accountNumber);
      formData.append("ifscCode", ifscCode);
      if (optimizedProductFile) {
        formData.append("productImage", optimizedProductFile);
      }
      if (optimizedBankFile) {
        formData.append("bankProofImage", optimizedBankFile);
      }

      const isUpdating = Boolean(editingId);
      const savedResponse = isUpdating
        ? await updateFinanceRequest(editingId, formData)
        : await createFinanceRequest(formData);

      const savedRecord = savedResponse?.data || savedResponse || {};
      const existingRecord = isUpdating
        ? userRecords.find((item) => item._id === editingId)
        : null;

      const resolvedProductUrl = buildPublicUploadUrl(
        savedRecord.productImage ||
          savedRecord.productImageUrl ||
          existingRecord?.productImage
      );

      const resolvedBankProofUrl = buildPublicUploadUrl(
        savedRecord.bankProofImage ||
          savedRecord.bankProofImageUrl ||
          existingRecord?.bankProofImage
      );

      const assignedVerifier = getAssignedVerifier(currentUser);
      const recipientEmails = getRecipientsForRequester(
        currentUser,
        EXTRA_RECIPIENTS
      );

      // Fire email notification in background so UI doesn't wait on third-party mail latency
      sendFormEmailToRecipients(recipientEmails, {
        reqId: savedRecord.reqId || existingRecord?.reqId || "",
        recordId: savedRecord._id || editingId || "",
        actionType: isUpdating ? "Updated" : "Submitted",
        requestedBy: currentUser,
        assignedVerifier,
        date,
        partyName,
        natureOfPayment,
        amount,
        accountHolderName,
        accountNumber,
        ifscCode,
        productImageUrl: resolvedProductUrl,
        bankProofUrl: resolvedBankProofUrl,
      }).catch((mailErr) => {
        const detailedError =
          mailErr?.text || mailErr?.message || JSON.stringify(mailErr);
        console.error("Email notification error details:", mailErr);
        alert("Request saved, but email notification failed: " + detailedError);
      });

      resetForm();
      await loadUserRecords(currentUser);
    } catch (err) {
      alert(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="nz-auth-wrapper">
        <div className="nz-auth-card">
          <img src={LOGO_URL} alt="NettZero Logo" />
          <h2>Finance Request Portal</h2>
          <p>Select your name and enter your password to raise a request</p>
          <form onSubmit={handleLogin} autoComplete="off">
            <div className="nz-form-group">
              <label>Select User</label>
              <select
                className="nz-select"
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
              >
                {REQUESTER_USERS.map((u) => (
                  <option key={u.name} value={u.name}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="nz-form-group">
              <label>Password</label>
              <input
                type="password"
                className="nz-input"
                placeholder="Enter your password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
              />
            </div>
            {authError && <div className="nz-error">{authError}</div>}
            <button type="submit" className="nz-btn-primary" style={{ marginTop: "1rem" }}>
              Access Request Form
            </button>
          </form>
        </div>
      </div>
    );
  }

  const assignedVerifier = getAssignedVerifier(currentUser);

  return (
    <div>
      <style>{`
        @keyframes nzSpin {
          to { transform: rotate(360deg); }
        }
        .nz-btn-spinner {
          width: 15px;
          height: 15px;
          border: 2px solid #ffffff;
          border-top-color: transparent;
          border-radius: 50%;
          display: inline-block;
          animation: nzSpin 0.75s linear infinite;
        }
        .nz-btn-submitting {
          opacity: 0.65;
          cursor: not-allowed;
          background-color: #64748b !important;
        }
      `}</style>

      <div className="nz-page-header">
        <div className="nz-user-badge">
          <span>Logged in as Requester:</span>
          <span style={{ color: "#0f766e", fontSize: "1.05rem" }}>{currentUser}</span>
        </div>
        <button className="nz-logout-btn" onClick={handleLogout} disabled={isSubmitting}>
          Logout
        </button>
      </div>

      <div className="nz-card">
        <h3 className="nz-card-title">
          {editingId ? "Edit Payment Request" : "New Payment Request Form"}
        </h3>
        <form onSubmit={handleSubmit}>
          <div className="nz-form-grid">
            <div className="nz-form-group">
              <label>Date *</label>
              <input
                type="date"
                className="nz-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="nz-form-group">
              <label>Party Name *</label>
              <input
                type="text"
                className="nz-input"
                placeholder="Vendor / Party Name"
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="nz-form-group">
              <label>Nature of Payment *</label>
              <input
                type="text"
                className="nz-input"
                placeholder="e.g., Travel, Hardware, Consulting"
                value={natureOfPayment}
                onChange={(e) => setNatureOfPayment(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="nz-form-group">
              <label>Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                className="nz-input"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="nz-form-group">
              <label>Supporting / Verified By (Backend Assigned)</label>
              <input
                type="text"
                className="nz-input"
                value={`Auto-routed to ${assignedVerifier} (Verifier)`}
                readOnly
              />
            </div>

            <div className="nz-form-group">
              <label>Product / Bill Image (Optional)</label>
              <input
                ref={productInputRef}
                type="file"
                accept="image/*"
                className="nz-input"
                onChange={(e) => setImageFile(e.target.files[0] || null)}
                disabled={isSubmitting}
              />
            </div>
          </div>

          <div className="nz-bank-section">
            <h4>Beneficiary Bank Details</h4>
            <div className="nz-form-grid">
              <div className="nz-form-group" style={{ marginBottom: 0 }}>
                <label>Account Holder Name *</label>
                <input
                  type="text"
                  className="nz-input"
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>
              <div className="nz-form-group" style={{ marginBottom: 0 }}>
                <label>Account Number *</label>
                <input
                  type="text"
                  className="nz-input"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>
              <div className="nz-form-group" style={{ marginBottom: 0 }}>
                <label>IFSC Code *</label>
                <input
                  type="text"
                  className="nz-input"
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>
              <div className="nz-form-group" style={{ marginBottom: 0 }}>
                <label>Bank Details Image (Cancelled Cheque / Passbook)</label>
                <input
                  ref={bankProofInputRef}
                  type="file"
                  accept="image/*"
                  className="nz-input"
                  onChange={(e) => setBankProofFile(e.target.files[0] || null)}
                  disabled={isSubmitting}
                />
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <button
              type="submit"
              className={`nz-btn-primary ${isSubmitting ? "nz-btn-submitting" : ""}`}
              disabled={isSubmitting}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              {isSubmitting && <span className="nz-btn-spinner" aria-hidden="true" />}
              <span>
                {isSubmitting
                  ? "Uploading data..."
                  : editingId
                  ? "Update Payment Request"
                  : "Submit Payment Request"}
              </span>
            </button>
            {editingId && (
              <button
                type="button"
                className="nz-logout-btn"
                style={{ padding: "0 1.2rem" }}
                onClick={resetForm}
                disabled={isSubmitting}
              >
                Cancel Edit
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="nz-card">
        <h3 className="nz-card-title">
          My Submitted Requests ({currentUser}) — {userRecords.length}
        </h3>
        <div className="nz-table-responsive">
          <table className="nz-table">
            <thead>
              <tr>
                <th>Req ID</th>
                <th>Date</th>
                <th>Party Name</th>
                <th>Nature</th>
                <th>Amount (₹)</th>
                <th>Bank Details</th>
                <th>Verified By</th>
                <th>Product Image</th>
                <th>Bank Proof</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="11" style={{ textAlign: "center" }}>Loading...</td>
                </tr>
              ) : userRecords.length === 0 ? (
                <tr>
                  <td colSpan="11" style={{ textAlign: "center", color: "#64748b" }}>
                    No payment requests submitted by {currentUser} yet.
                  </td>
                </tr>
              ) : (
                userRecords.map((item) => {
                  const imgUrl = resolveFileUrl(item.productImage);
                  const bankImgUrl = resolveFileUrl(item.bankProofImage);
                  return (
                    <tr key={item._id}>
                      <td><strong>{item.reqId}</strong></td>
                      <td>{item.date}</td>
                      <td>{item.partyName}</td>
                      <td>{item.natureOfPayment}</td>
                      <td><strong>₹{Number(item.amount).toFixed(2)}</strong></td>
                      <td>
                        <div>{item.bankDetails?.accountHolderName}</div>
                        <small style={{ color: "#64748b" }}>
                          A/C: {item.bankDetails?.accountNumber} | IFSC: {item.bankDetails?.ifscCode}
                        </small>
                      </td>
                      <td>{item.supportingVerifiedBy}</td>
                      <td>
                        {imgUrl ? (
                          <a href={imgUrl} target="_blank" rel="noreferrer">
                            <img src={imgUrl} alt="Attachment" className="nz-thumb" />
                          </a>
                        ) : (
                          <span style={{ color: "#94a3b8", fontSize: "0.8rem" }}>No Image</span>
                        )}
                      </td>
                      <td>
                        {bankImgUrl ? (
                          <a href={bankImgUrl} target="_blank" rel="noreferrer">
                            <img src={bankImgUrl} alt="Cancelled Cheque / Passbook" className="nz-thumb" />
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
                              : item.status === "Verified"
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
                              maxWidth: "200px",
                              lineHeight: 1.35,
                            }}
                          >
                            <strong>Reason:</strong> {item.rejectionComment}
                          </div>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="nz-action-btn btn-verify"
                          onClick={() => handleEditClick(item)}
                          disabled={isSubmitting}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="nz-action-btn btn-reject"
                          onClick={() => handleDeleteClick(item._id)}
                          disabled={isSubmitting}
                        >
                          Delete
                        </button>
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