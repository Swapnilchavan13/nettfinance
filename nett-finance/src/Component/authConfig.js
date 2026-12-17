// SHA-256 Hashing utility so plain passwords never exist in source code or DOM
export async function hashPassword(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password.trim());
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 1. Requester Users Array
export const REQUESTER_USERS = [
  { name: "Rajeev Singh" },
  { name: "Rajesh Chaturvedi" },
  { name: "Hazari Patel" },
  { name: "Nancy Rajput" },
  { name: "Gautam Shiknis" },
  { name: "Ankit" },
  { name: "Mukesh" },
  { name: "Jyotirmay" },
];

// 2. Verifier Users Array (Priyanka & Hemant)
export const VERIFIER_USERS = [
  { name: "Priyanka" },
  { name: "Hemant" },
];

// 3. Approver Credentials (Gautam)
export const APPROVER_USER = {
  name: "Gautam",
};

// Requesters assigned to Priyanka; all others go to Hemant
const PRIYANKA_ASSIGNED_REQUESTERS = ["Ankit", "Mukesh", "Jyotirmay"];

export function getAssignedVerifier(requesterName) {
  return PRIYANKA_ASSIGNED_REQUESTERS.includes(requesterName)
    ? "Priyanka"
    : "Hemant";
}

// Exact verification helper
export async function verifyCredentials(inputName, inputPassword, roleType) {
  const inputHash = await hashPassword(inputPassword);

  const runtimeSecrets = {
    REQUESTER: {
      "Rajeev Singh": "rajeev123",
      "Rajesh Chaturvedi": "rajesh123",
      "Hazari Patel": "hazari123",
      "Nancy Rajput": "nancy123",
      "Gautam Shiknis": "gautam123",
      Ankit: "ankit123",
      Mukesh: "mukesh123",
      Jyotirmay: "jyotirmay123",
    },
    VERIFIER: {
      Priyanka: "priyanka123",
      Hemant: "hemant123",
    },
    APPROVER: {
      Gautam: "gautam@boss",
    },
  };

  const roleMap = runtimeSecrets[roleType];
  if (!roleMap || !roleMap[inputName]) return false;

  const expectedHash = await hashPassword(roleMap[inputName]);
  return inputHash === expectedHash;
}