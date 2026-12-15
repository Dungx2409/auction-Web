const { getKnex, mapUserRow } = require('./shared/dbUtils');

async function createUser({ name, address, email, passwordHash, dateOfBirth = null, role = 'bidder' }) {
  const db = getKnex();
  const payload = {
    full_name: name,
    email: String(email).trim().toLowerCase(),
    password_hash: passwordHash,
    address: address || null,
    date_of_birth: dateOfBirth || null,
    role,
  };
  const [inserted] = await db('users').insert(payload).returning('*');
  return mapUserRow(inserted);
}

async function updateUser(userId, updates = {}) {
  if (!userId) return null;
  const db = getKnex();
  const payload = {
    updated_at: db.fn.now(),
  };

  if (updates.name !== undefined) payload.full_name = updates.name;
  if (updates.email !== undefined) payload.email = String(updates.email).trim().toLowerCase();
  if (updates.address !== undefined) payload.address = updates.address;
  if (updates.dateOfBirth !== undefined) payload.date_of_birth = updates.dateOfBirth || null;
  if (updates.passwordHash !== undefined) payload.password_hash = updates.passwordHash;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.role !== undefined) payload.role = updates.role;

  const [updated] = await db('users').where({ id: userId }).update(payload).returning('*');
  return mapUserRow(updated);
}

module.exports = {
  createUser,
  updateUser,
};
