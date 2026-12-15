const express = require('express');
const dataService = require('../services/dataService');
const { badRequest, notFound } = require('../utils/apiError');

const router = express.Router();

router.get('/:id/ratings', async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw badRequest('Mã người dùng không hợp lệ.');
  }
  const user = await dataService.getUserById(userId);
  if (!user) {
    throw notFound('Không tìm thấy người dùng.');
  }

  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const history = await dataService.getRatingsReceivedByUser(user.id, { limit });

  const ratingPlus = Number(user.ratingPlus || 0);
  const ratingMinus = Number(user.ratingMinus || 0);
  const ratingTotal = ratingPlus + ratingMinus;
  const ratingPercent =
    ratingTotal > 0 ? Math.round((ratingPlus / ratingTotal) * 100) : null;

  res.json({
    success: true,
    profileUser: {
      id: String(user.id),
      name: user.name,
      role: user.role,
      status: user.status || 'active',
      createdAt: user.createdAt,
      ratingPlus,
      ratingMinus,
      ratingTotal,
      ratingPercent,
    },
    ratings: {
      summary: {
        plus: ratingPlus,
        minus: ratingMinus,
        total: ratingTotal,
        percent: ratingPercent,
      },
      history,
    },
  });
});

module.exports = router;
