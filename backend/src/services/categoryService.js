const { getKnex } = require('./shared/dbUtils');

let resetCategoryCache = null;

function setResetCategoryCache(fn) {
  resetCategoryCache = fn;
}

async function getAllCategoriesFlat() {
  const db = getKnex();
  const rows = await db('categories')
    .select('id', 'name', 'parent_id', 'description', 'created_at')
    .orderBy('parent_id', 'asc')
    .orderBy('name', 'asc');

  return rows.map((row) => ({
    id: String(row.id),
    name: row.name,
    parentId: row.parent_id != null ? String(row.parent_id) : null,
    description: row.description || '',
    createdAt: row.created_at,
  }));
}

async function getParentCategories() {
  const db = getKnex();
  const rows = await db('categories')
    .select('id', 'name', 'description', 'created_at')
    .whereNull('parent_id')
    .orderBy('name', 'asc');

  return rows.map((row) => ({
    id: String(row.id),
    name: row.name,
    description: row.description || '',
    createdAt: row.created_at,
  }));
}

async function getCategoryWithChildren(id) {
  if (!id) return null;
  const db = getKnex();

  const category = await db('categories')
    .select('id', 'name', 'parent_id', 'description', 'created_at')
    .where('id', id)
    .first();

  if (!category) return null;

  const children = await db('categories')
    .select('id', 'name', 'description', 'created_at')
    .where('parent_id', id)
    .orderBy('name', 'asc');

  return {
    id: String(category.id),
    name: category.name,
    parentId: category.parent_id != null ? String(category.parent_id) : null,
    description: category.description || '',
    createdAt: category.created_at,
    children: children.map((child) => ({
      id: String(child.id),
      name: child.name,
      description: child.description || '',
      createdAt: child.created_at,
    })),
  };
}

async function createCategory({ name, parentId = null, description = '' }) {
  if (!name || !name.trim()) {
    throw new Error('Tên danh mục không được để trống.');
  }

  const db = getKnex();
  const normalizedParentId = parentId ? Number(parentId) : null;

  if (normalizedParentId) {
    const parent = await db('categories')
      .select('id', 'parent_id')
      .where('id', normalizedParentId)
      .first();

    if (!parent) {
      throw new Error('Danh mục cha không tồn tại.');
    }

    if (parent.parent_id != null) {
      throw new Error('Chỉ hỗ trợ danh mục 2 cấp. Không thể tạo danh mục con của danh mục con.');
    }
  }

  const existsQuery = db('categories').whereRaw('LOWER(name) = ?', [name.trim().toLowerCase()]);
  if (normalizedParentId) {
    existsQuery.andWhere('parent_id', normalizedParentId);
  } else {
    existsQuery.whereNull('parent_id');
  }
  const existing = await existsQuery.first();

  if (existing) {
    throw new Error('Danh mục với tên này đã tồn tại ở cùng cấp.');
  }

  const [inserted] = await db('categories')
    .insert({
      name: name.trim(),
      parent_id: normalizedParentId,
      description: description?.trim() || null,
    })
    .returning(['id', 'name', 'parent_id', 'description', 'created_at']);

  if (resetCategoryCache) resetCategoryCache();

  return {
    id: String(inserted.id),
    name: inserted.name,
    parentId: inserted.parent_id != null ? String(inserted.parent_id) : null,
    description: inserted.description || '',
    createdAt: inserted.created_at,
  };
}

async function updateCategory(id, { name, parentId, description }) {
  if (!id) throw new Error('ID danh mục không hợp lệ.');

  const db = getKnex();
  const category = await db('categories')
    .select('id', 'parent_id')
    .where('id', id)
    .first();

  if (!category) throw new Error('Danh mục không tồn tại.');

  const updates = {};

  if (name !== undefined) {
    if (!name || !name.trim()) throw new Error('Tên danh mục không được để trống.');

    const targetParentId = parentId !== undefined ? (parentId || null) : category.parent_id;
    const existsQuery = db('categories')
      .whereRaw('LOWER(name) = ?', [name.trim().toLowerCase()])
      .whereNot('id', id);

    if (targetParentId) {
      existsQuery.andWhere('parent_id', targetParentId);
    } else {
      existsQuery.whereNull('parent_id');
    }

    const existing = await existsQuery.first();
    if (existing) throw new Error('Danh mục với tên này đã tồn tại ở cùng cấp.');

    updates.name = name.trim();
  }

  if (parentId !== undefined) {
    const normalizedParentId = parentId ? Number(parentId) : null;
    if (normalizedParentId && String(normalizedParentId) === String(id)) {
      throw new Error('Không thể đặt danh mục làm cha của chính nó.');
    }

    if (normalizedParentId) {
      const parent = await db('categories')
        .select('id', 'parent_id')
        .where('id', normalizedParentId)
        .first();
      if (!parent) throw new Error('Danh mục cha không tồn tại.');
      if (parent.parent_id != null) {
        throw new Error('Chỉ hỗ trợ danh mục 2 cấp. Không thể di chuyển vào danh mục con.');
      }

      const hasChildren = await db('categories').where('parent_id', id).first();
      if (hasChildren) {
        throw new Error('Danh mục này có danh mục con. Không thể di chuyển thành danh mục cấp 2.');
      }
    }

    updates.parent_id = normalizedParentId;
  }

  if (description !== undefined) {
    updates.description = description?.trim() || null;
  }

  if (Object.keys(updates).length === 0) {
    return getCategoryWithChildren(id);
  }

  await db('categories').where('id', id).update(updates);
  if (resetCategoryCache) resetCategoryCache();

  return getCategoryWithChildren(id);
}

async function deleteCategory(id) {
  if (!id) throw new Error('ID danh mục không hợp lệ.');

  const db = getKnex();
  const category = await db('categories').select('id', 'name').where('id', id).first();
  if (!category) throw new Error('Danh mục không tồn tại.');

  const childCount = await db('categories').where('parent_id', id).count('id as count').first();
  if (parseInt(childCount.count, 10) > 0) {
    throw new Error('Không thể xóa danh mục có danh mục con. Vui lòng xóa các danh mục con trước.');
  }

  const productCount = await db('products').where('category_id', id).count('id as count').first();
  if (parseInt(productCount.count, 10) > 0) {
    throw new Error('Không thể xóa danh mục đã có sản phẩm.');
  }

  await db('categories').where('id', id).delete();
  if (resetCategoryCache) resetCategoryCache();

  return { success: true, deletedId: String(id), deletedName: category.name };
}

async function getCategoryStats() {
  const db = getKnex();
  const stats = await db('categories as c')
    .leftJoin('products as p', 'p.category_id', 'c.id')
    .select('c.id')
    .count('p.id as productCount')
    .groupBy('c.id');

  const map = new Map();
  stats.forEach((row) => {
    map.set(String(row.id), parseInt(row.productCount, 10) || 0);
  });
  return map;
}

async function getCategoriesForAdmin() {
  const [categories, statsMap] = await Promise.all([
    getAllCategoriesFlat(),
    getCategoryStats(),
  ]);

  const map = new Map();
  categories.forEach((cat) => {
    map.set(cat.id, {
      ...cat,
      productCount: statsMap.get(cat.id) || 0,
      children: [],
    });
  });

  const roots = [];
  map.forEach((node) => {
    if (node.parentId) {
      const parent = map.get(node.parentId);
      if (parent) parent.children.push(node);
    } else {
      roots.push(node);
    }
  });

  roots.forEach((root) => {
    const childProductCount = root.children.reduce((sum, child) => sum + child.productCount, 0);
    root.totalProductCount = root.productCount + childProductCount;
  });

  return roots;
}

module.exports = {
  setResetCategoryCache,
  getAllCategoriesFlat,
  getParentCategories,
  getCategoryWithChildren,
  createCategory,
  updateCategory,
  deleteCategory,
  getCategoryStats,
  getCategoriesForAdmin,
};
