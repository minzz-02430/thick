const { randomBytes } = require('node:crypto');
const { pool } = require('../../config/db');

function createServiceError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function decimalToCents(value) {
  const amount = String(value);
  const match = amount.match(/^(0|[1-9]\d{0,9})(?:\.(\d{1,2}))?$/);
  if (!match) {
    throw createServiceError('Giá trị tiền trong hợp đồng không hợp lệ', 500);
  }

  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

function centsToDecimal(cents) {
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, '0');
  return `${whole}.${fraction}`;
}

function generateInvoiceNumber() {
  return `INV-${Date.now()}-${randomBytes(6).toString('hex').toUpperCase()}`;
}

// Phiếu thu tạo ra ở trạng thái chờ phụ huynh thanh toán; chỉ khi trung tâm xác nhận mới cộng vào số đã thu của hợp đồng.
async function createInvoice({ contractId, amountPaid, paymentMethod, cashierId, user }) {
  let connection;
  let transactionStarted = false;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [contracts] = await connection.execute(
      `SELECT c.id, c.total_amount, c.paid_amount, c.payment_status, c.student_id, COALESCE(k.branch,s.branch) AS branch
       FROM contracts AS c
       INNER JOIN students AS s ON s.id = c.student_id
       LEFT JOIN classes k ON k.id=c.class_id
       WHERE c.id = ?
       FOR UPDATE`,
      [contractId],
    );

    const contract = contracts[0];
    if (!contract) {
      throw createServiceError('Không tìm thấy hợp đồng', 404);
    }
    if (user && user.role !== 'admin' && (!user.branch || contract.branch !== user.branch)) {
      throw createServiceError('Bạn không có quyền tạo phiếu thu cho cơ sở khác', 403);
    }

    // Phiếu thu chưa được xác nhận vẫn giữ chỗ trong số tiền còn lại, tránh lập trùng vượt hợp đồng.
    const [openRows] = await connection.execute(
      `SELECT COALESCE(SUM(amount_paid), 0.00) AS open_amount
       FROM invoices
       WHERE contract_id = ? AND status <> 'paid'`,
      [contractId],
    );
    const totalCents = decimalToCents(contract.total_amount);
    const paidCents = decimalToCents(contract.paid_amount);
    const openCents = decimalToCents(Number(openRows[0]?.open_amount ?? 0).toFixed(2));
    const paymentCents = decimalToCents(amountPaid);

    if (paidCents + openCents + paymentCents > totalCents) {
      throw createServiceError('Khoản thu vượt quá số tiền còn lại của hợp đồng', 409);
    }

    let invoiceId;
    let invoiceNumber;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      invoiceNumber = generateInvoiceNumber();

      try {
        const [result] = await connection.execute(
          `INSERT INTO invoices
             (contract_id, invoice_number, amount_paid, payment_method, status, cashier_id)
           VALUES (?, ?, ?, ?, 'pending', ?)`,
          [contractId, invoiceNumber, amountPaid, paymentMethod, cashierId],
        );
        invoiceId = result.insertId;
        break;
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY' || attempt === 2) {
          throw error;
        }
      }
    }

    const [parents] = await connection.execute(
      'SELECT parent_id FROM parent_student WHERE student_id = ?',
      [contract.student_id],
    );
    for (const parent of parents) {
      await connection.execute(
        'INSERT INTO notifications (user_id, type, title, body) VALUES (?, ?, ?, ?)',
        [parent.parent_id, 'invoice', `Phiếu thu mới ${invoiceNumber} cần thanh toán`,
          `Số tiền ${amountPaid} đ. Sau khi chuyển khoản, trung tâm sẽ xác nhận đã nhận.`],
      );
    }
    await connection.execute(
      'INSERT INTO audit_log (user_id, action) VALUES (?, ?)',
      [cashierId, `Tạo phiếu thu ${invoiceNumber} chờ thanh toán`],
    );

    await connection.commit();
    transactionStarted = false;

    return {
      id: invoiceId,
      contractId,
      invoiceNumber,
      amountPaid,
      paymentMethod,
      status: 'pending',
      cashierId,
      contractPaidAmount: centsToDecimal(paidCents),
      contractPaymentStatus: contract.payment_status,
    };
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Failed to roll back invoice transaction:', rollbackError);
      }
    }

    throw error;
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function getCurrentMonthRevenue(branch=null) {
  const [rows] = await pool.execute(
    `SELECT
       DATE_FORMAT(DATE_ADD(COALESCE(paid_at,created_at), INTERVAL 7 HOUR), '%Y-%m') AS month,
       COALESCE(SUM(amount_paid), 0.00) AS totalRevenue
     FROM invoices
     WHERE status = 'paid'
       AND (? IS NULL OR contract_id IN (
         SELECT ct.id FROM contracts ct JOIN students s ON s.id=ct.student_id
         LEFT JOIN classes k ON k.id=ct.class_id WHERE COALESCE(k.branch,s.branch)=?
       ))
       AND DATE_FORMAT(DATE_ADD(COALESCE(paid_at,created_at), INTERVAL 7 HOUR), '%Y-%m') = DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR), '%Y-%m')
     GROUP BY DATE_FORMAT(DATE_ADD(COALESCE(paid_at,created_at), INTERVAL 7 HOUR), '%Y-%m')`, [branch,branch],
  );

  if (rows.length === 0) {
    const [currentMonth] = await pool.execute(
      `SELECT DATE_FORMAT(DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR), '%Y-%m') AS month`,
    );

    return {
      month: currentMonth[0].month,
      totalRevenue: '0.00',
    };
  }

  return {
    month: rows[0].month,
    totalRevenue: String(rows[0].totalRevenue),
  };
}

async function getDashboardKpis(branch=null) {
  const [rows] = await pool.execute(
    `SELECT
       (
         SELECT COUNT(*)
         FROM students AS s
         WHERE (? IS NULL OR s.branch=?) AND EXISTS (
           SELECT 1
           FROM enrollments AS e
           WHERE e.student_id = s.id
             AND e.status = 'active'
         )
       ) AS active_students,
       (
         SELECT COUNT(*)
         FROM classes AS c
         WHERE c.status = 'active' AND (? IS NULL OR c.branch=?)
       ) AS active_classes,
       (
         SELECT COALESCE(SUM(ct.total_amount), 0.00)
         FROM contracts AS ct JOIN students s ON s.id=ct.student_id
         LEFT JOIN classes k ON k.id=ct.class_id WHERE (? IS NULL OR COALESCE(k.branch,s.branch)=?)
       ) AS total_contract_amount`, [branch,branch,branch,branch,branch,branch],
  );

  const kpis = rows[0];
  return {
    activeStudents: Number(kpis.active_students),
    activeClasses: Number(kpis.active_classes),
    totalContractAmount: String(kpis.total_contract_amount),
  };
}

async function getDashboardActivities() {
  const [activities] = await pool.execute(
    `SELECT
       cr.id,
       cr.user_id,
       u.name AS requester_name,
       cr.type,
       cr.description,
       cr.status,
       cr.created_at
     FROM customer_requests AS cr
     INNER JOIN users AS u ON u.id = cr.user_id
     ORDER BY cr.created_at DESC, cr.id DESC
     LIMIT 5`,
  );

  return activities;
}

module.exports = {
  createInvoice,
  getCurrentMonthRevenue,
  getDashboardKpis,
  getDashboardActivities,
};
