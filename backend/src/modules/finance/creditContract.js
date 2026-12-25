// Both invoicing APIs call this inside the transaction that marks the invoice paid.
// Evaluate the balance inside UPDATE so simultaneous payments cannot over-credit it.
async function creditContract(connection, invoiceId, amount) {
  const [updated] = await connection.execute(
    `UPDATE contracts SET payment_status = IF(paid_amount + CAST(? AS DECIMAL(12,2)) >= total_amount, 'paid', 'partially_paid'),
         paid_amount = paid_amount + CAST(? AS DECIMAL(12,2))
       WHERE id = (SELECT contract_id FROM invoices WHERE id = ? AND amount_paid = CAST(? AS DECIMAL(12,2)) AND status = 'paid')
         AND ? > 0 AND paid_amount + CAST(? AS DECIMAL(12,2)) <= total_amount`,
    [amount, amount, invoiceId, amount, amount, amount],
  );
  if (updated.affectedRows !== 1) {
    throw Object.assign(new Error('Số tiền không khớp hóa đơn hoặc vượt dư nợ hợp đồng.'), { statusCode: 409 });
  }
}
module.exports = { creditContract };
