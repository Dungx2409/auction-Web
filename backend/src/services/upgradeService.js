const { getKnex } = require('./shared/dbUtils');

async function getUpgradeRequestByUser(userId) {
  if (!userId) return null;
  const db = getKnex();
  const row = await db('user_upgrade_requests')
    .where({ user_id: userId })
    .orderBy('request_date', 'desc')
    .first();

  if (!row) return null;

  return {
    id: String(row.id),
    userId: String(row.user_id),
    requestDate: row.request_date,
    status: row.status,
    adminNote: row.admin_note,
    notificationSeen: row.notification_seen ?? false,
  };
}

async function getPendingUpgradeRequests() {
  return getAllUpgradeRequests({ status: 'pending', limit: 100 });
}

async function getAllUpgradeRequests(options = {}) {
  const { status, limit = 50 } = options;
  const db = getKnex();
  let query = db('user_upgrade_requests as ur')
    .leftJoin('users as u', 'u.id', 'ur.user_id')
    .select(
      'ur.id',
      'ur.user_id',
      'ur.request_date',
      'ur.status',
      'ur.admin_note',
      'u.full_name',
      'u.email',
      'u.rating_pos',
      'u.rating_neg',
      'u.created_at as user_created_at'
    )
    .orderBy('ur.request_date', status === 'pending' ? 'asc' : 'desc')
    .limit(limit);

  if (status && status !== 'all') {
    query = query.where('ur.status', status);
  }

  const rows = await query;

  return rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    requestDate: row.request_date,
    status: row.status,
    adminNote: row.admin_note,
    user: {
      id: String(row.user_id),
      name: row.full_name || `Người dùng #${row.user_id}`,
      email: row.email,
      ratingPlus: Number(row.rating_pos || 0),
      ratingMinus: Number(row.rating_neg || 0),
      createdAt: row.user_created_at,
    },
  }));
}

async function createUpgradeRequest(userId) {
  if (!userId) throw new Error('User ID is required');
  const db = getKnex();

  const user = await db('users').where({ id: userId }).first();
  if (!user) throw new Error('Người dùng không tồn tại.');
  if (user.role !== 'bidder') {
    throw new Error('Chỉ tài khoản bidder mới có thể yêu cầu nâng cấp.');
  }

  const existingRequest = await db('user_upgrade_requests')
    .where({ user_id: userId, status: 'pending' })
    .first();

  if (existingRequest) {
    throw new Error('Bạn đã có một yêu cầu đang chờ duyệt.');
  }

  const [inserted] = await db('user_upgrade_requests')
    .insert({
      user_id: userId,
      status: 'pending',
    })
    .returning('*');

  return {
    id: String(inserted.id),
    userId: String(inserted.user_id),
    requestDate: inserted.request_date,
    status: inserted.status,
    adminNote: inserted.admin_note,
  };
}

async function approveUpgradeRequest(requestId, adminNote = '') {
  if (!requestId) throw new Error('Request ID is required');
  const db = getKnex();

  const request = await db('user_upgrade_requests').where({ id: requestId }).first();
  if (!request) throw new Error('Yêu cầu không tồn tại.');
  if (request.status !== 'pending') throw new Error('Yêu cầu đã được xử lý.');

  await db.transaction(async (trx) => {
    await trx('user_upgrade_requests')
      .where({ id: requestId })
      .update({
        status: 'approved',
        admin_note: adminNote || null,
        notification_seen: false,
      });

    await trx('users')
      .where({ id: request.user_id })
      .update({
        role: 'seller',
        updated_at: trx.fn.now(),
      });
  });

  const updated = await db('user_upgrade_requests').where({ id: requestId }).first();
  return {
    id: String(updated.id),
    userId: String(updated.user_id),
    requestDate: updated.request_date,
    status: updated.status,
    adminNote: updated.admin_note,
  };
}

async function rejectUpgradeRequest(requestId, adminNote = '') {
  if (!requestId) throw new Error('Request ID is required');
  const db = getKnex();

  const request = await db('user_upgrade_requests').where({ id: requestId }).first();
  if (!request) throw new Error('Yêu cầu không tồn tại.');
  if (request.status !== 'pending') throw new Error('Yêu cầu đã được xử lý.');

  await db('user_upgrade_requests')
    .where({ id: requestId })
    .update({
      status: 'rejected',
      admin_note: adminNote || null,
    });

  const updated = await db('user_upgrade_requests').where({ id: requestId }).first();
  return {
    id: String(updated.id),
    userId: String(updated.user_id),
    requestDate: updated.request_date,
    status: updated.status,
    adminNote: updated.admin_note,
  };
}

async function getUpgradeRequestCounts() {
  const db = getKnex();
  const rows = await db('user_upgrade_requests')
    .select('status')
    .count('id as count')
    .groupBy('status');

  const counts = { pending: 0, approved: 0, rejected: 0, total: 0 };
  rows.forEach((row) => {
    const status = String(row.status).toLowerCase();
    const count = Number(row.count || 0);
    if (Object.prototype.hasOwnProperty.call(counts, status)) {
      counts[status] = count;
    }
    counts.total += count;
  });
  return counts;
}

async function hasUnseenUpgradeNotification(userId) {
  if (!userId) return false;
  const db = getKnex();
  const row = await db('user_upgrade_requests')
    .where({ user_id: userId, status: 'approved', notification_seen: false })
    .first();
  return Boolean(row);
}

async function markUpgradeNotificationSeen(userId) {
  if (!userId) return false;
  const db = getKnex();
  const updated = await db('user_upgrade_requests')
    .where({ user_id: userId, status: 'approved', notification_seen: false })
    .update({ notification_seen: true });
  return updated > 0;
}

module.exports = {
  getUpgradeRequestByUser,
  getPendingUpgradeRequests,
  getAllUpgradeRequests,
  createUpgradeRequest,
  approveUpgradeRequest,
  rejectUpgradeRequest,
  getUpgradeRequestCounts,
  hasUnseenUpgradeNotification,
  markUpgradeNotificationSeen,
};
