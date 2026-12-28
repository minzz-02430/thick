const { pool } = require('../../config/db');

function createServiceError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function createRequest({ userId, type, description }) {
  const [result] = await pool.execute(
    `INSERT INTO customer_requests (user_id, type, description)
     VALUES (?, ?, ?)`,
    [userId, type, description],
  );

  return {
    id: result.insertId,
    userId,
    type,
    description,
    status: 'pending',
  };
}

// Child-specific routing is recorded with the CRM ticket in the same transaction.
async function learnerTickets() {
  const [[row]] = await pool.execute("SELECT JSON_EXTRACT(extra, '$.tickets') AS tickets FROM crm_workspace WHERE id=1");
  const tickets = typeof row?.tickets === 'string' ? JSON.parse(row.tickets) : row?.tickets;
  return new Map((tickets || []).filter(t => t.studentId && t.branch && t.dbId)
    .map(t => [String(t.dbId), t]));
}

async function getPendingRequests(branch=null) {
  const [requests] = await pool.execute(
    `SELECT
       cr.id,
       cr.user_id,
       u.name AS requester_name, u.branch AS requester_branch,
       cr.type,
       cr.description,
       cr.status,
       cr.created_at
     FROM customer_requests AS cr
     INNER JOIN users AS u ON u.id = cr.user_id
     WHERE cr.status = 'pending'
     ORDER BY cr.created_at ASC, cr.id ASC`,
  );

  const tickets = await learnerTickets();
  return requests.flatMap(({requester_branch, ...row}) => {
    const ticket = tickets.get(String(row.id));
    if (branch && branch !== (ticket?.branch || requester_branch)) return [];
    return [ticket ? {...row, studentId:ticket.studentId, student:ticket.student} : row];
  });
}

async function updateRequestStatus(requestId, status, branch=null) {
  const ticket = (await learnerTickets()).get(String(requestId));
  if (ticket && branch && branch !== ticket.branch) throw createServiceError('Không tìm thấy yêu cầu hỗ trợ', 404);
  // For legacy requests without a learner, keep the SQL check on the parent's branch.
  const ownerBranch = ticket ? null : branch;
  await pool.execute(
    `UPDATE customer_requests
     SET status = ?
     WHERE id = ? AND (? IS NULL OR user_id IN (SELECT id FROM users WHERE branch=?))`,
    [status, requestId,ownerBranch,ownerBranch],
  );

  const [requests] = await pool.execute(
    `SELECT id, user_id, type, description, status, created_at
     FROM customer_requests
     WHERE id = ? AND (? IS NULL OR user_id IN (SELECT id FROM users WHERE branch=?))
     LIMIT 1`,
    [requestId,ownerBranch,ownerBranch],
  );

  if (requests.length === 0) {
    throw createServiceError('Không tìm thấy yêu cầu hỗ trợ', 404);
  }

  return requests[0];
}

module.exports = { createRequest, getPendingRequests, updateRequestStatus };
